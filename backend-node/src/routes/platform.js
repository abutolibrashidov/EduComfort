/** /platform — platform owner console: institutions, users, plan prices, growth, notifications. */
import os from "node:os";
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, where, enumValue, transaction } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, optBool, validateBody } from "../lib/params.js";
import { logger } from "../lib/logger.js";
import { requireUser } from "../middleware/auth.js";
import { s3Configured } from "../lib/storage.js";
import { isPlatformOwner } from "../lib/permissions.js";
import { hashPassword } from "../lib/security.js";
import { normalizePhone } from "../services/users.js";
import { cascadeDeleteUser, deletedPhone } from "../services/users.js";
import { cascadeDeleteInstitution, seedDefaultPrices, getPlanSettings, setPlatformSetting } from "../services/institutions.js";
import { monthRange } from "../services/stats.js";
import { usageStats } from "../services/usage.js";
import * as passwordReset from "../services/passwordReset.js";
import { recordAudit, revokeAllForUser } from "../services/authSessions.js";
import { whereLogin } from "../services/users.js";
import { GENERAL_DEFAULTS, getGeneralSettings, generalSettingKey, assertInstitutionCapacity } from "../services/platformSettings.js";

const router = createRouter();

/** super_admin owns one institution (anyone can register as one), so it never reaches these endpoints. */
function platformOwnerOnly(req, _res, next) {
  if (!isPlatformOwner(req.user)) return next(forbidden("Access denied: Platform Owner only"));
  next();
}

const countOf = async (q) => Number((await q.count({ c: "*" }).first())?.c || 0);

// Prices are readable by any signed-in user (billing pages show them)
router.get("/settings/prices", requireUser, async () => {
  await seedDefaultPrices();
  return getPlanSettings();
});

router.use(requireUser, platformOwnerOnly);

router.put("/settings/prices", async (req) => {
  const p = validateBody(req.body, {
    small_price: "numeric", medium_price: "numeric", large_price: "numeric", enterprise_price: "numeric",
    small_limit: "int", medium_limit: "int", large_limit: "int", enterprise_limit: "int",
  });
  await seedDefaultPrices();
  const out = {};
  for (const size of ["small", "medium", "large", "enterprise"]) {
    out[`${size}_price`] = Number(p[`${size}_price`]);
    out[`${size}_limit`] = Math.trunc(Number(p[`${size}_limit`]));
    await setPlatformSetting(`plan_price_${size}`, out[`${size}_price`]);
    await setPlatformSetting(`plan_limit_${size}`, out[`${size}_limit`]);
  }
  return out;
});

router.get("/settings/general", async () => getGeneralSettings());

router.put("/settings/general", async (req) => {
  const d = validateBody(req.body, {
    platform_name: "string", support_email: "string", default_language: "string", max_institutions: "int",
    maintenance_mode: "bool", allow_self_registration: "bool",
  });
  if (!["uz", "ru", "en"].includes(d.default_language)) throw badRequest("default_language must be uz, ru or en");
  if (Number(d.max_institutions) < 1) throw badRequest("max_institutions must be at least 1");
  d.maintenance_mode = Boolean(d.maintenance_mode);
  d.allow_self_registration = Boolean(d.allow_self_registration);
  d.max_institutions = Math.trunc(Number(d.max_institutions));
  for (const name of Object.keys(GENERAL_DEFAULTS)) await setPlatformSetting(generalSettingKey(name), d[name]);
  return getGeneralSettings();
});

/** Database round-trip time; null when the database is unreachable. */
async function pingDb() {
  const started = Date.now();
  try {
    await db.raw("select 1");
    return Date.now() - started;
  } catch {
    return null;
  }
}

router.get("/dashboard", async () => {
  const totalInstitutions = await countOf(db("institutions").whereNot("subdomain", "like", "%__deleted_%"));
  const activeInstitutions = await countOf(db("institutions").where(where("institutions", { is_active: true })));
  const totalUsers = await countOf(db("users"));
  const individualLearners = await countOf(db("users").where("role", "student").whereNull("institution_id"));

  let revenueMtd = 0;
  try {
    const s = await getPlanSettings();
    const price = { small: s.small_price, medium: s.medium_price, large: s.large_price, enterprise: s.enterprise_price };
    const subs = hydrateAll(
      "institution_subscriptions",
      await db("institution_subscriptions").where("status", enumValue("institution_subscriptions", "status", "active"))
    );
    for (const sub of subs) revenueMtd += price[sub.plan] || 0;
  } catch (err) {
    logger.warn(`Revenue calc skipped: ${err.message}`);
  }
  return {
    stats: {
      total_institutions: totalInstitutions,
      active_institutions: activeInstitutions,
      total_users: totalUsers,
      individual_learners: individualLearners,
      revenue_mtd: revenueMtd,
      system_health: (await pingDb()) == null ? 0 : 100,
    },
  };
});

router.get("/institutions", async () => {
  const institutions = hydrateAll("institutions", await db("institutions").whereNot("subdomain", "like", "%__deleted_%").orderBy("id"));
  const counts = await db("users").whereNotNull("institution_id").groupBy("institution_id").select("institution_id").count({ c: "*" });
  const countBy = new Map(counts.map((c) => [c.institution_id, Number(c.c)]));
  const studentCounts = await db("users").whereNotNull("institution_id").where("role", "student")
    .groupBy("institution_id").select("institution_id").count({ c: "*" });
  const studentsBy = new Map(studentCounts.map((c) => [c.institution_id, Number(c.c)]));
  const admins = await db("users")
    .whereIn("role", ["admin", "super_admin"])
    .where(where("users", { is_active: true }))
    .orderBy([{ column: "is_super_admin", order: "desc" }, { column: "id", order: "asc" }])
    .select("id", "institution_id");
  const adminBy = new Map();
  for (const a of admins) if (!adminBy.has(a.institution_id)) adminBy.set(a.institution_id, a.id);
  const branchCounts = await db("branches").groupBy("institution_id").select("institution_id").count({ c: "*" });
  const branchesBy = new Map(branchCounts.map((c) => [c.institution_id, Number(c.c)]));
  const planBy = new Map(
    hydrateAll("institution_subscriptions", await db("institution_subscriptions").select("institution_id", "plan", "status"))
      .map((s) => [s.institution_id, s])
  );

  return institutions.map((inst) => ({
    id: inst.id,
    name: inst.name,
    subdomain: inst.subdomain,
    institution_type: inst.institution_type,
    is_active: inst.is_active,
    created_at: inst.created_at,
    user_count: countBy.get(inst.id) || 0,
    student_count: studentsBy.get(inst.id) || 0,
    ai_credits_balance: inst.ai_credits_balance || 0,
    admin_id: adminBy.get(inst.id) ?? null,
    branch_count: branchesBy.get(inst.id) || 0,
    subscription_tier: inst.subscription_tier,
    // Billing plan (small/medium/large/enterprise) once one is assigned
    plan: planBy.get(inst.id)?.plan || null,
    subscription_status: planBy.get(inst.id)?.status || null,
  }));
});

router.post("/institutions", async (req, res) => {
  const d = validateBody(req.body, {
    name: "string", subdomain: "string", admin_first_name: "string", admin_last_name: "string",
    admin_phone: "string", admin_password: "string", subscription_plan: "string?", ai_credits: "numeric?",
    institution_type: "string?",
  });
  const subdomain = d.subdomain.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,100}$/.test(subdomain)) throw badRequest("Subdomain may contain only letters, digits and dashes");
  const phone = normalizePhone(d.admin_phone);
  await assertInstitutionCapacity();
  if (d.admin_password.length < 6) throw badRequest("Password must be at least 6 characters");
  const institutionType = String(d.institution_type || "CENTER").toUpperCase();
  if (!["CENTER", "SCHOOL"].includes(institutionType)) throw badRequest("institution_type must be CENTER or SCHOOL");

  if (await db("institutions").where("subdomain", subdomain).first("id")) throw badRequest("Subdomain already taken");
  if (await db("users").where("phone_number", phone).first("id")) throw badRequest("Phone number already registered");

  const plan = d.subscription_plan || "basic";
  const institution = await transaction(async (trx) => {
    const inst = await insert(
      "institutions",
      {
        name: d.name.trim(),
        brand_name: d.name.trim(),
        subdomain,
        institution_type: institutionType,
        subscription_tier: plan,
        ai_credits_balance: Number(d.ai_credits || 0),
        is_active: true,
      },
      trx
    );
    await insert(
      "users",
      {
        first_name: d.admin_first_name,
        last_name: d.admin_last_name,
        phone_number: phone,
        password_hash: hashPassword(d.admin_password),
        role: "super_admin",
        is_super_admin: true,
        institution_id: inst.id,
        is_active: true,
      },
      trx
    );
    await insert(
      "platform_notifications",
      {
        title: "Yangi muassasa ro'yxatdan o'tdi",
        message: `'${d.name}' muassasasi muvaffaqiyatli yaratildi. Admin: ${d.admin_first_name} ${d.admin_last_name} (${phone}). Tarif: ${plan}.`,
        notification_type: "success",
        related_institution_id: inst.id,
      },
      trx
    );
    return inst;
  });
  return status(res, 201, {
    message: `Institution '${institution.name}' created successfully`,
    institution_id: institution.id,
    admin_phone: phone,
  });
});

router.post("/institutions/:institutionId/suspend", async (req) => {
  const inst = await findById("institutions", intParam(req.params.institutionId, "institution_id"));
  if (!inst) throw notFound("Institution not found");
  await update("institutions", { id: inst.id }, { is_active: false });
  return { message: `Institution '${inst.name}' suspended` };
});

router.post("/institutions/:institutionId/activate", async (req) => {
  const inst = await findById("institutions", intParam(req.params.institutionId, "institution_id"));
  if (!inst) throw notFound("Institution not found");
  await update("institutions", { id: inst.id }, { is_active: true });
  return { message: `Institution '${inst.name}' activated` };
});

/** Deactivate now (freeing the subdomain), delete everything in the background. */
/** Permanently removes an institution and all its data (suspended ones too); answers once the rows are gone. */
router.delete("/institutions/:institutionId", async (req) => {
  const id = intParam(req.params.institutionId, "institution_id");
  const inst = await findById("institutions", id);
  if (!inst) throw notFound("Institution not found");

  // Hidden from every list straight away, even if the cleanup below stops half way
  if (!inst.subdomain.includes("__deleted_")) {
    await update("institutions", { id }, { is_active: false, subdomain: `${inst.subdomain.slice(0, 80)}__deleted_${id}` });
  }
  await cascadeDeleteInstitution(id);
  if (await findById("institutions", id)) throw badRequest(`Institution '${inst.name}' could not be fully deleted, try again`);
  logger.warn(`Institution ${id} '${inst.name}' deleted by user_id=${req.user.id}`);
  return { message: `Institution '${inst.name}' deleted`, status: "deleted", id };
});

router.put("/institutions/:institutionId/credits", async (req) => {
  const inst = await findById("institutions", intParam(req.params.institutionId, "institution_id"));
  if (!inst) throw notFound("Institution not found");
  const { credits } = validateBody(req.body, { credits: "numeric" });
  if (Number(credits) < 0) throw badRequest("Credits cannot be negative");
  await update("institutions", { id: inst.id }, { ai_credits_balance: Number(credits) });
  return { message: `Credits updated for '${inst.name}'`, ai_credits_balance: Number(credits) };
});

router.get("/users", async () => {
  const rows = await db("users as u")
    .leftJoin("institutions as i", "i.id", "u.institution_id")
    // Blocked users stay listed so they can be unblocked; deleted ones carry a "del…" phone
    .where((b) => b.whereNull("u.phone_number").orWhereNot("u.phone_number", "like", "del%"))
    .whereNot("u.role", "platform_owner")
    .orderBy("u.id")
    .select("u.*", "i.name as institution_name", "i.institution_type");
  return hydrateAll("users", rows).map((u) => ({
    id: u.id,
    name: `${u.first_name} ${u.last_name}`,
    email: u.email,
    phone: u.phone_number,
    role: u.role,
    institution_id: u.institution_id,
    institution_name: u.institution_name || "Individual / N/A",
    // SCHOOL / CENTER, or null for independent learners
    institution_type: u.institution_id ? u.institution_type || "CENTER" : null,
    created_at: u.created_at,
    is_active: u.is_active,
  }));
});

router.get("/waitlist", async () => {
  const rows = hydrateAll("waitlist_entries", await db("waitlist_entries").orderBy("created_at", "desc"));
  return rows.map((e) => ({ id: e.id, email: e.email, source: e.source, created_at: e.created_at }));
});

router.delete("/users/:userId", async (req) => {
  const id = intParam(req.params.userId, "user_id");
  if (id === req.user.id) throw badRequest("Cannot delete yourself");
  const user = await findById("users", id);
  if (!user || !user.is_active) return { message: `User ${id} already deleted`, status: "already_deleted" };
  const name = `${user.first_name} ${user.last_name}`;
  await update("users", { id }, {
    is_active: false,
    phone_number: deletedPhone(id, user.phone_number),
    email: user.email ? `${user.email}__deleted_${id}` : null,
    access_code: null,
  });
  setImmediate(() => cascadeDeleteUser(id).catch((err) => logger.error(`User ${id} delete failed: ${err.message}`)));
  return { message: `User '${name}' is being deleted`, status: "processing" };
});

router.post("/users/:userId/block", async (req) => {
  const id = intParam(req.params.userId, "user_id");
  if (id === req.user.id) throw badRequest("Cannot block yourself");
  const user = await findById("users", id);
  if (!user) throw notFound("User not found");
  await update("users", { id }, { is_active: false });
  return { message: `User '${user.first_name}' blocked` };
});

router.post("/users/:userId/unblock", async (req) => {
  const user = await findById("users", intParam(req.params.userId, "user_id"));
  if (!user) throw notFound("User not found");
  await update("users", { id: user.id }, { is_active: true });
  return { message: `User '${user.first_name}' unblocked` };
});

router.get("/health", async () => {
  const dbLatency = await pingDb();
  const mem = process.memoryUsage();
  const total = os.totalmem();
  const [load1] = os.loadavg();
  const settings = await getGeneralSettings().catch(() => GENERAL_DEFAULTS);
  return {
    status: dbLatency == null ? "down" : "operational",
    checked_at: new Date().toISOString(),
    services: [
      { name: "API", status: "operational", latency_ms: 0 },
      { name: "Database", status: dbLatency == null ? "down" : "operational", latency_ms: dbLatency },
      { name: "File storage", status: s3Configured() ? "operational" : "local", latency_ms: null },
    ],
    resources: {
      uptime_seconds: Math.round(process.uptime()),
      process_memory_mb: Math.round(mem.rss / 1048576),
      heap_used_mb: Math.round(mem.heapUsed / 1048576),
      heap_total_mb: Math.round(mem.heapTotal / 1048576),
      system_memory_percent: Math.round(((total - os.freemem()) / total) * 100),
      cpu_load_percent: Math.min(100, Math.round((load1 / os.cpus().length) * 100)),
      node_version: process.version,
    },
    maintenance_mode: Boolean(settings.maintenance_mode),
  };
});

router.get("/stats/growth", async () => {
  const now = new Date();
  const growth = [];
  for (let i = 5; i >= 0; i--) {
    const [start, end] = monthRange(now, -i);
    const users = await countOf(db("users").where("created_at", ">=", start).where("created_at", "<", end).whereNot("role", "platform_owner"));
    const institutions = await countOf(db("institutions").where("created_at", ">=", start).where("created_at", "<", end));
    const label = start.toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
    growth.push({ month: label, users, institutions });
  }
  return { growth };
});

/** Requests and active users per institution and per Tashkent hour of day, last `days` days (default 7). */
router.get("/stats/usage", async (req) => {
  const days = Math.min(Math.max(parseInt(req.query.days, 10) || 7, 1), 90);
  return usageStats(days);
});

// ───────────────────────── leader password reset requests ─────────────────────────

/** "Telegram is not working" requests, each with the leader accounts that use that number. */
router.get("/reset-requests", async (req) => {
  const status = ["pending", "resolved", "rejected"].includes(req.query.status) ? req.query.status : null;
  let q = db("password_reset_requests").orderBy("id", "desc").limit(200);
  if (status) q = q.where("status", status);
  const rows = await q;
  const out = [];
  for (const r of rows) {
    const ids = (await whereLogin(db("users"), r.phone_number).whereIn("role", passwordReset.LEADER_ROLES).select("id")).map((u) => u.id);
    const matches = ids.length
      ? await db("users as u").leftJoin("institutions as i", "i.id", "u.institution_id").whereIn("u.id", ids)
        .select("u.id", "u.first_name", "u.last_name", "u.role", "u.phone_number", "i.name as institution_name")
      : [];
    out.push({ ...r, matches });
  }
  return out;
});

/** The owner has checked the person: give that leader account a temporary password (shown once). */
router.post("/reset-requests/:id/temp-password", async (req) => {
  const request = await findById("password_reset_requests", intParam(req.params.id, "id"));
  if (!request) throw notFound("So'rov topilmadi");
  const userId = intParam(String(req.body?.user_id ?? ""), "user_id");
  const user = await findById("users", userId);
  if (!user || !passwordReset.LEADER_ROLES.includes(user.role)) throw badRequest("Faqat muassasa rahbari hisobiga vaqtinchalik parol beriladi");
  const temporary = passwordReset.temporaryPassword();
  await update("users", { id: user.id }, { password_hash: hashPassword(temporary) });
  await revokeAllForUser(user.id);
  await update("password_reset_requests", { id: request.id }, { status: "resolved", resolved_by: req.user.id, resolved_at: new Date() });
  await recordAudit("password.temp_issued", { req, user, actor: req.user, request_id: request.id });
  logger.warn(`Temporary password issued for user_id=${user.id} by owner user_id=${req.user.id}`);
  return { temporary_password: temporary, user_id: user.id };
});

router.post("/reset-requests/:id/reject", async (req) => {
  const request = await findById("password_reset_requests", intParam(req.params.id, "id"));
  if (!request) throw notFound("So'rov topilmadi");
  await update("password_reset_requests", { id: request.id }, { status: "rejected", resolved_by: req.user.id, resolved_at: new Date() });
  await recordAudit("password.reset_request_rejected", { req, actor: req.user, request_id: request.id });
  return { status: "rejected" };
});

router.get("/notifications", async (req) => {
  let q = db("platform_notifications").orderBy("created_at", "desc");
  if (optBool(req.query.unread_only)) q = q.where((b) => b.where(where("platform_notifications", { is_read: false })).orWhereNull("is_read"));
  return hydrateAll("platform_notifications", await q.limit(50)).map((n) => ({
    id: n.id,
    title: n.title,
    message: n.message,
    notification_type: n.notification_type,
    is_read: Boolean(n.is_read),
    related_institution_id: n.related_institution_id,
    created_at: n.created_at,
  }));
});

router.patch("/notifications/read-all", async () => {
  await db("platform_notifications").update(where("platform_notifications", { is_read: true }));
  return { message: "All notifications marked as read" };
});

router.patch("/notifications/:notificationId/read", async (req) => {
  const n = await findOne("platform_notifications", { id: intParam(req.params.notificationId, "notification_id") });
  if (!n) throw notFound("Notification not found");
  await update("platform_notifications", { id: n.id }, { is_read: true });
  return { message: "Marked as read" };
});

export default router;
