/** /staff — staff dashboard and profile. */
import { createRouter } from "../lib/router.js";
import { db, findById, hydrateAll, update, where } from "../db/index.js";
import { badRequest, forbidden } from "../lib/errors.js";
import { optInt, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { hashPassword, verifyPassword } from "../lib/security.js";
import { normalizePhone } from "../services/users.js";
import { attendanceRate, paymentCollectionRate, courseCompletionRate, revenueSummary } from "../services/stats.js";

const router = createRouter();
router.use(requireUser);

const STAFF_ROLES = ["staff", "admin", "super_admin", "school_owner", "school_principal", "school_registrar", "institution_admin"];

router.use((req, _res, next) => {
  if (!STAFF_ROLES.includes(req.user.role)) return next(forbidden("Only authorized users can access this endpoint"));
  next();
});

const countOf = async (q) => Number((await q.count({ c: "*" }).first())?.c || 0);

router.get("/dashboard", async (req) => {
  let instId = req.user.institution_id;
  const staffId = optInt(req.query.staff_id);
  if (staffId) {
    if (req.user.role === "super_admin") {
      const target = await findById("users", staffId);
      // Only staff of the owner's own institution
      if (target && target.institution_id === req.user.institution_id) instId = target.institution_id;
    } else if (staffId !== req.user.id) {
      throw forbidden("Cannot view other staff data");
    }
  }

  const inst = instId ? await findById("institutions", instId) : null;
  const users = () => db("users").where("institution_id", instId);
  const rev = await revenueSummary(instId);

  const recent = hydrateAll("users", await users().orderBy("created_at", "desc").limit(10));
  const branches = hydrateAll("branches", await db("branches").where("institution_id", instId).orderBy("id"));
  const studentCounts = await users().where("role", "student").whereNotNull("branch_id").groupBy("branch_id").select("branch_id").count({ c: "*" });
  const countByBranch = new Map(studentCounts.map((r) => [r.branch_id, Number(r.c)]));

  return {
    stats: {
      total_branches: await countOf(db("branches").where("institution_id", instId)),
      total_users: await countOf(users()),
      active_students: await countOf(users().where({ role: "student", ...where("users", { is_active: true }) })),
      pending_approvals: await countOf(users().where(where("users", { is_active: false }))),
      ...rev,
      attendance_rate: await attendanceRate({ institutionId: instId }),
      collection_rate: await paymentCollectionRate({ institutionId: instId }),
      completion_rate: await courseCompletionRate({ institutionId: instId }),
    },
    recent_registrations: recent.map((u) => ({
      id: u.id,
      first_name: u.first_name,
      last_name: u.last_name || "",
      phone_number: u.phone_number,
      role: u.role,
      created_at: u.created_at,
      is_active: u.is_active,
    })),
    branch_summary: branches.map((b) => ({
      id: b.id,
      name: b.name,
      phone_number: b.phone_number,
      student_count: countByBranch.get(b.id) || 0,
      is_active: b.is_active,
    })),
    institution: inst
      ? { id: inst.id, name: inst.name, logo_url: inst.logo_url, primary_color: inst.primary_color, secondary_color: inst.secondary_color }
      : null,
  };
});

router.get("/profile", async (req) => {
  const s = req.user;
  const branch = s.branch_id ? await findById("branches", s.branch_id) : null;
  return {
    id: s.id,
    first_name: s.first_name,
    last_name: s.last_name,
    email: s.email,
    phone: s.phone_number,
    address: s.address,
    avatar: s.avatar,
    employee_id: s.employee_id,
    join_date: s.created_at,
    status: s.status || "active",
    branch: branch?.name ?? null,
    stats: {
      total_users_managed: await countOf(db("users").where("institution_id", s.institution_id)),
      total_branches: await countOf(db("branches").where("institution_id", s.institution_id)),
    },
  };
});

router.put("/profile", async (req) => {
  const d = validateBody(req.body, { first_name: "string", last_name: "string", email: "string?", phone: "string", address: "string?" });
  const phone = normalizePhone(d.phone);
  const email = d.email?.trim() || null;
  if (await db("users").where("phone_number", phone).whereNot("id", req.user.id).first("id")) throw badRequest("Phone number already in use");
  if (email && (await db("users").whereRaw("lower(email) = ?", [email.toLowerCase()]).whereNot("id", req.user.id).first("id"))) {
    throw badRequest("Email already in use");
  }
  await update("users", { id: req.user.id }, { first_name: d.first_name, last_name: d.last_name, email, phone_number: phone, address: d.address ?? null });
  return {
    message: "Profile updated successfully",
    staff: { id: req.user.id, first_name: d.first_name, last_name: d.last_name, email, phone },
  };
});

router.post("/change-password", async (req) => {
  const d = validateBody(req.body, { current_password: "string", new_password: "string" });
  if (!verifyPassword(d.current_password, req.user.password_hash)) throw badRequest("Current password is incorrect");
  if (d.new_password.length < 6) throw badRequest("New password must be at least 6 characters");
  await update("users", { id: req.user.id }, { password_hash: hashPassword(d.new_password) });
  return { message: "Password changed successfully" };
});

export default router;
