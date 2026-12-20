/** /public — unauthenticated pages: stats, institutions, teachers, profiles, waitlist. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, where, enumValue } from "../db/index.js";
import { badRequest, notFound } from "../lib/errors.js";
import { intParam, optInt, validateBody } from "../lib/params.js";
import { optionalUser } from "../middleware/auth.js";
import { perMinute } from "../middleware/rateLimit.js";
import { isAdminOrHigher } from "../lib/permissions.js";
import { normalizePhone } from "../services/users.js";

const router = createRouter();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const countOf = async (q) => Number((await q.count({ c: "*" }).first())?.c || 0);

/** A pending (inactive) student account that an admin approves later. */
router.post("/profile-setup", perMinute(5), async (req) => {
  const d = validateBody(req.body, { first_name: "string", last_name: "string", phone_number: "string", email: "string?", address: "string?", parent_name: "string?", parent_phone: "string?" });
  const phone = normalizePhone(d.phone_number);
  if (await db("users").where("phone_number", phone).first("id")) throw badRequest("User with this phone number already exists");
  if (d.email && !EMAIL_RE.test(d.email)) throw badRequest("Invalid email address");
  const user = await insert("users", {
    first_name: d.first_name,
    last_name: d.last_name,
    phone_number: phone,
    email: d.email || null,
    role: "student",
    is_active: false,
    password_hash: "",
    address: d.address ?? null,
    parent_name: d.parent_name ?? null,
    parent_phone_number: d.parent_phone ? normalizePhone(d.parent_phone) : null,
  });
  return { message: "Profile setup completed successfully. Please wait for admin approval.", user_id: user.id, status: "pending_approval" };
});

router.get("/certificates", () => []);

/** What a scanned leaderboard certificate QR checks: the certificate exists and who it was issued to. */
router.get("/certificates/:code", perMinute(30), async (req) => {
  const code = String(req.params.code || "");
  if (!/^[0-9a-f]{16}$/.test(code)) throw notFound("Sertifikat topilmadi.");
  const row = await db("leaderboard_winners as w")
    .join("users as u", "u.id", "w.student_id")
    .join("leaderboard_events as e", "e.id", "w.event_id")
    .leftJoin("groups as g", "g.id", "e.group_id")
    .leftJoin("institutions as i", "i.id", "g.institution_id")
    .where("w.verify_code", code)
    .first("w.rank", "w.total_points", "w.certificate_url", "w.created_at", "u.first_name", "u.last_name", "g.name as group_name", "i.name as institution_name");
  if (!row) throw notFound("Sertifikat topilmadi.");
  const w = hydrateAll("leaderboard_winners", [row])[0];
  return {
    valid: true,
    student_name: `${w.first_name} ${w.last_name || ""}`.trim(),
    rank: w.rank,
    total_points: w.total_points,
    group_name: w.group_name ?? null,
    institution_name: w.institution_name ?? null,
    issued_at: w.created_at,
    certificate_url: w.certificate_url,
  };
});
router.get("/events", () => []);
router.get("/lessons", () => []);

router.get("/stats", async () => {
  const active = where("users", { is_active: true });
  return {
    total_students: await countOf(db("users").where({ role: "student", ...active })),
    total_teachers: await countOf(db("users").whereIn("role", ["teacher", "school_teacher"]).where(active)),
    success_rate: 95,
    average_score: 8.2,
    years_of_experience: 10,
  };
});

/** Email to notify when individual learner sign-up opens. Idempotent per email. */
router.post("/waitlist", perMinute(5), async (req, res) => {
  const d = validateBody(req.body, { email: "string", source: "string?" });
  const email = d.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw badRequest("Invalid email address");
  if (!(await findOne("waitlist_entries", { email }))) {
    await insert("waitlist_entries", { email, source: String(d.source || "learner").slice(0, 50) });
  }
  return status(res, 201, { message: "You are on the list" });
});

router.get("/profile/:userId", optionalUser, async (req) => {
  const user = await findById("users", intParam(req.params.userId, "user_id"));
  if (!user || !user.is_active) throw notFound("User not found");
  const inst = user.institution_id ? await findById("institutions", user.institution_id) : null;
  let bio = user.bio;
  if (inst && isAdminOrHigher(user) && !bio) bio = inst.description;

  let stats = null;
  if (["teacher", "school_teacher"].includes(user.role)) {
    const groups = await db("groups as g")
      .leftJoin("subjects as s", "s.id", "g.subject_id")
      .where("g.teacher_id", user.id)
      .where("g.status", enumValue("groups", "status", "active"))
      .select("g.current_students", "s.name as subject_name");
    const avg = await db("teacher_ratings").where("teacher_id", user.id).avg({ a: "rating" }).first();
    stats = {
      group_count: groups.length,
      student_count: groups.reduce((s, g) => s + (g.current_students || 0), 0),
      average_rating: Math.round(Number(avg?.a || 0) * 10) / 10,
      subjects: [...new Set(groups.map((g) => g.subject_name).filter(Boolean))],
    };
  }

  const isFollowing = req.user
    ? Boolean(await db("user_follows").where({ follower_id: req.user.id, followed_id: user.id }).first("id"))
    : false;

  return {
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name || "",
    role: user.role,
    avatar_url: user.avatar,
    bio,
    institution_name: inst?.name ?? null,
    institution_logo: inst?.logo_url ?? null,
    institution_description: inst?.description ?? null,
    contact_email: ["student", "parent"].includes(user.role) ? null : user.email,
    is_following: isFollowing,
    stats,
  };
});

router.get("/institutions", async (req) => {
  const limit = Math.min(optInt(req.query.limit) ?? 20, 200);
  const rows = hydrateAll("institutions", await db("institutions").where(where("institutions", { is_active: true })).whereNot("subdomain", "like", "%__deleted_%").limit(limit));
  const counts = await db("courses").whereIn("institution_id", rows.map((r) => r.id)).groupBy("institution_id").select("institution_id").count({ c: "*" });
  const byInst = new Map(counts.map((c) => [c.institution_id, Number(c.c)]));
  return rows.map((i) => ({ id: i.id, name: i.name, logo_url: i.logo_url, description: i.description, course_count: byInst.get(i.id) || 0, rating: 4.8 }));
});

router.get("/teachers", async (req) => {
  const limit = Math.min(optInt(req.query.limit) ?? 20, 200);
  const rows = await db("users as u")
    .leftJoin("institutions as i", "i.id", "u.institution_id")
    .whereIn("u.role", ["teacher", "school_teacher"])
    .where("u.is_active", where("users", { is_active: true }).is_active)
    .limit(limit)
    .select("u.id", "u.first_name", "u.last_name", "u.avatar", "i.name as institution_name");
  const subjects = rows.length
    ? await db("groups as g").join("subjects as s", "s.id", "g.subject_id").whereIn("g.teacher_id", rows.map((r) => r.id)).distinct("g.teacher_id", "s.name")
    : [];
  return rows.map((t) => ({
    id: t.id,
    first_name: t.first_name,
    last_name: t.last_name || "",
    avatar_url: t.avatar,
    institution_name: t.institution_name || "Independent",
    subjects: subjects.filter((s) => s.teacher_id === t.id).map((s) => s.name),
  }));
});

export default router;
