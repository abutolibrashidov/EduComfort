/** /student — the student's dashboard, courses, payments, teachers and profile. */
import { createRouter } from "../lib/router.js";
import { db, findById, hydrateAll, update, enumValue, where } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { hashPassword, verifyPassword } from "../lib/security.js";
import { recordAudit } from "../services/authSessions.js";
import { normalizePhone } from "../services/users.js";
import { attendanceRate, courseCompletionRate } from "../services/stats.js";
import { targetStudentId, activeGroupIds, groupInfos, studentPayments, studentDashboard } from "../services/students.js";

const router = createRouter();
router.use(requireUser);

// Admins open these pages for a student via ?student_id (impersonation)
const ALLOWED = ["student", "admin", "super_admin", "school_owner", "school_principal", "school_registrar", "institution_admin", "staff", "platform_owner"];
router.use((req, _res, next) => {
  if (!ALLOWED.includes(req.user.role)) return next(forbidden("Only students and admins can access this endpoint"));
  next();
});

const target = (req) => targetStudentId(req.user, req.query.student_id);

router.get("/dashboard", async (req) => studentDashboard(await target(req)));

router.get("/courses", async (req) => {
  const groups = await groupInfos(await activeGroupIds(await target(req)));
  return groups.map(({ status, teacher_id, ...g }) => g);
});

router.get("/payments", async (req) => studentPayments(await target(req)));

router.get("/rating", async (req) => {
  const studentId = await target(req);
  const student = await findById("users", studentId);
  return {
    // No ranking is computed for this view; null instead of a made-up "Top 10%"
    rank: null,
    total_score: student?.xp ?? 0,
    attendance_rate: await attendanceRate({ studentId }),
    assignment_completion: await courseCompletionRate({ studentId }),
  };
});

/** The student's own teachers (those who teach one of the student's groups) with their group stats. */
router.get("/teachers", async (req) => {
  const student = await findById("users", await target(req));
  if (!student) throw notFound("Student not found");
  if (!student.institution_id) return [];

  // Only the teachers of the student's groups: "Mening o'qituvchilarim" and the rating page
  // must not list (or let the student rate) teachers who do not teach them
  const groupIds = await activeGroupIds(student.id);
  if (!groupIds.length) return [];
  const teacherIds = db("groups").whereIn("id", groupIds).whereNotNull("teacher_id").select("teacher_id");
  const teachers = await db("users")
    .where({ institution_id: student.institution_id })
    .whereIn("id", teacherIds)
    .whereIn("role", ["teacher", "school_teacher"])
    .where(where("users", { is_active: true }))
    .select("id", "first_name", "last_name", "phone_number", "avatar");
  if (!teachers.length) return [];
  const ids = teachers.map((t) => t.id);

  const groups = hydrateAll(
    "groups",
    await db("groups as g")
      .leftJoin("subjects as s", "s.id", "g.subject_id")
      .whereIn("g.teacher_id", ids)
      .where("g.status", enumValue("groups", "status", "active"))
      .select("g.teacher_id", "g.level", "g.current_students", "s.name as subject_name")
  );
  const ratings = new Map(
    (await db("teacher_ratings").whereIn("teacher_id", ids).groupBy("teacher_id").select("teacher_id").avg({ a: "rating" })).map((r) => [r.teacher_id, Number(r.a || 0)])
  );
  const following = new Set((await db("user_follows").where("follower_id", req.user.id).whereIn("followed_id", ids).select("followed_id")).map((r) => r.followed_id));

  return teachers.map((t) => {
    const tg = groups.filter((g) => g.teacher_id === t.id);
    return {
      id: t.id,
      first_name: t.first_name,
      last_name: t.last_name,
      role: "teacher",
      phone: t.phone_number,
      avatar: t.avatar,
      is_following: following.has(t.id),
      stats: {
        group_count: tg.length,
        student_count: tg.reduce((s, g) => s + (g.current_students || 0), 0),
        levels: [...new Set(tg.map((g) => g.level).filter(Boolean))],
        subjects: [...new Set(tg.map((g) => g.subject_name).filter(Boolean))],
        average_rating: Math.round((ratings.get(t.id) || 0) * 10) / 10,
      },
    };
  });
});

router.get("/profile", async (req) => {
  const student = await findById("users", await target(req));
  if (!student) throw notFound("Student not found");
  const groupIds = await activeGroupIds(student.id);
  const subjects = groupIds.length ? await db("groups").whereIn("id", groupIds).whereNotNull("subject_id").countDistinct({ c: "subject_id" }).first() : { c: 0 };
  const branch = student.branch_id ? await findById("branches", student.branch_id) : null;
  return {
    id: student.id,
    first_name: student.first_name,
    last_name: student.last_name || "",
    email: student.email,
    phone: student.phone_number,
    address: student.address,
    parent_name: student.parent_name,
    parent_phone: student.parent_phone_number,
    avatar: student.avatar,
    student_id: student.student_token,
    join_date: student.created_at,
    status: student.status || "active",
    branch: branch?.name ?? null,
    stats: {
      enrolled_courses: Number(subjects?.c || 0),
      enrolled_groups: groupIds.length,
      attendance_rate: await attendanceRate({ studentId: student.id }),
      completion_rate: await courseCompletionRate({ studentId: student.id }),
    },
  };
});

router.put("/profile", async (req) => {
  const id = await target(req);
  const d = validateBody(req.body, { first_name: "string", last_name: "string", email: "string?", phone: "string", address: "string?", parent_name: "string?", parent_phone: "string?" });
  const phone = normalizePhone(d.phone);
  const email = d.email?.trim() || null;
  if (await db("users").where("phone_number", phone).whereNot("id", id).first("id")) throw badRequest("Phone number already in use");
  if (email && (await db("users").whereRaw("lower(email) = ?", [email.toLowerCase()]).whereNot("id", id).first("id"))) throw badRequest("Email already in use");
  await update("users", { id }, {
    first_name: d.first_name,
    last_name: d.last_name,
    email,
    phone_number: phone,
    address: d.address ?? null,
    parent_name: d.parent_name ?? null,
    parent_phone_number: d.parent_phone ? normalizePhone(d.parent_phone) : null,
  });
  return { message: "Profile updated successfully", student: { id, first_name: d.first_name, last_name: d.last_name, email, phone } };
});

router.post("/change-password", async (req) => {
  const student = await findById("users", await target(req));
  if (!student) throw notFound("Student not found");
  const d = validateBody(req.body, { current_password: "string", new_password: "string" });
  if (!verifyPassword(d.current_password, student.password_hash)) throw badRequest("Current password is incorrect");
  if (d.new_password.length < 6) throw badRequest("New password must be at least 6 characters");
  await update("users", { id: student.id }, { password_hash: hashPassword(d.new_password) });
  await recordAudit("password.changed", { req, user: student, actor: student });
  return { message: "Password changed successfully" };
});

/** Attendance grid over the last 30 class dates of the student's groups. */
router.get("/attendance/history", async (req) => {
  const studentId = await target(req);
  const groupIds = await activeGroupIds(studentId);
  if (!groupIds.length) return { dates: [], groups: [] };
  const names = new Map((await db("groups").whereIn("id", groupIds).select("id", "name")).map((g) => [g.id, g.name]));
  const dateRows = await db("attendance").whereIn("group_id", groupIds).distinct("date").orderBy("date", "desc").limit(30);
  const dates = dateRows.map((d) => String(d.date).slice(0, 10)).sort();
  const map = new Map();
  if (dates.length) {
    const recs = hydrateAll("attendance", await db("attendance").where("student_id", studentId).whereIn("group_id", groupIds).whereIn("date", dateRows.map((d) => d.date)));
    for (const r of recs) map.set(`${r.group_id}|${r.date}`, r.status);
  }
  return {
    dates,
    groups: groupIds.map((gid) => ({
      group_id: gid,
      group_name: names.get(gid) || "Unknown Group",
      attendance: Object.fromEntries(dates.map((d) => [d, map.get(`${gid}|${d}`) || "unmarked"])),
    })),
  };
});

export default router;
