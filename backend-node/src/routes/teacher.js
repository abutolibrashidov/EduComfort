/** /teacher — the teacher's control center: groups, students, materials, lessons, attendance, ratings. */
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, remove, enumValue, where } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { canViewUser, isAdminOrHigher } from "../lib/permissions.js";
import { hashPassword, verifyPassword } from "../lib/security.js";
import { recordAudit } from "../services/authSessions.js";
import { normalizePhone } from "../services/users.js";
import { attendanceRate } from "../services/stats.js";
import { saveUpload, deleteStored, uploader, extOf } from "../lib/storage.js";

const router = createRouter();
router.use(requireUser);

const TEACHER_ROLES = ["teacher", "school_teacher", "admin", "super_admin", "school_owner", "school_principal", "institution_admin", "platform_owner"];
const ALLOWED_EXTENSIONS = [".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".mp4", ".avi", ".png", ".jpg", ".jpeg"];
const ATT_STATUSES = ["present", "absent", "late", "excused"];
const DAY_ABBR = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

router.use((req, _res, next) => {
  if (!TEACHER_ROLES.includes(req.user.role)) return next(forbidden("Only teachers and admins can access this endpoint"));
  next();
});

/** The caller, or (for admins impersonating) ?teacher_id. */
async function targetTeacherId(req) {
  const id = optInt(req.query.teacher_id);
  if (!id) return req.user.id;
  const t = await findById("users", id);
  if (!t) throw notFound("Teacher not found");
  if (!canViewUser(req.user, t)) throw forbidden("Access denied: Cannot view this teacher's data");
  return t.id;
}

const activeGroups = async (teacherId) =>
  hydrateAll(
    "groups",
    await db("groups as g")
      .leftJoin("subjects as s", "s.id", "g.subject_id")
      .where("g.teacher_id", teacherId)
      .where("g.is_active", where("groups", { is_active: true }).is_active)
      .orderBy("g.id")
      .select("g.*", "s.name as subject_name")
  );

/** Teacher of the group, or an admin of its institution. */
async function accessibleGroup(req, groupId, teacherId) {
  const group = await findById("groups", groupId);
  if (!group) throw notFound("Group not found");
  if (group.teacher_id === teacherId) return group;
  if ((isAdminOrHigher(req.user) && group.institution_id === req.user.institution_id) || req.user.role === "platform_owner") return group;
  throw forbidden("You don't have access to this group");
}

async function activeStudentCounts(groupIds) {
  if (!groupIds.length) return new Map();
  const rows = await db("group_students").whereIn("group_id", groupIds).groupBy("group_id").select("group_id").count({ c: "*" });
  return new Map(rows.map((r) => [r.group_id, Number(r.c)]));
}

const groupStudents = (groupId) =>
  db("users as u").join("group_students as gs", "gs.student_id", "u.id").where("gs.group_id", groupId).orderBy("u.first_name").select("u.id", "u.first_name", "u.last_name", "u.email", "u.phone_number");

const today = () => new Date().toISOString().slice(0, 10);

router.get("/dashboard", async (req) => {
  const teacherId = await targetTeacherId(req);
  const groups = await activeGroups(teacherId);
  const groupIds = groups.map((g) => g.id);
  const counts = await activeStudentCounts(groupIds);

  const lessons = hydrateAll("lessons", await db("lessons").where("teacher_id", teacherId).where("lesson_date", ">=", today()).orderBy("lesson_date"));
  const exams = hydrateAll(
    "exams",
    await db("exams as e")
      .leftJoin("groups as g", "g.id", "e.group_id")
      .leftJoin("subjects as s", "s.id", "e.subject_id")
      .where("e.created_by_id", teacherId)
      .whereIn("e.status", [enumValue("exams", "status", "published"), enumValue("exams", "status", "in_progress")])
      .where("e.end_date", ">=", new Date())
      .select("e.*", "g.name as group_name", "s.name as subject_name")
  );
  const avg = await db("teacher_ratings").where("teacher_id", teacherId).avg({ a: "rating" }).first();
  const byId = new Map(groups.map((g) => [g.id, g]));

  // Next day (within a week) that has lessons: planned lessons plus regular group days
  let todays = [];
  for (let i = 0; i < 8 && !todays.length; i++) {
    const d = new Date(Date.now() + i * 86_400_000);
    const ds = d.toISOString().slice(0, 10);
    const dayName = DAY_ABBR[d.getUTCDay()];
    const planned = lessons.filter((l) => l.lesson_date === ds);
    for (const l of planned) {
      const g = byId.get(l.group_id);
      todays.push({ group_id: l.group_id, group_name: g?.name || "", subject: g?.subject_name || "", time: g?.start_time || "TBD", topic: l.title, lesson_date: ds });
    }
    const plannedIds = new Set(planned.map((l) => l.group_id));
    for (const g of groups) {
      if (!plannedIds.has(g.id) && g.days_of_week && g.days_of_week.includes(dayName)) {
        todays.push({ group_id: g.id, group_name: g.name, subject: g.subject_name || "", time: g.start_time || "TBD", topic: null, lesson_date: ds });
      }
    }
    todays.sort((a, b) => String(a.time).localeCompare(String(b.time)));
  }

  return {
    kpis: {
      total_groups: groups.length,
      total_students: [...counts.values()].reduce((s, n) => s + n, 0),
      active_courses: groups.filter((g) => g.status === "active").length,
      upcoming_lessons: lessons.length,
      upcoming_exams: exams.length,
      average_rating: Math.round(Number(avg?.a || 0) * 10) / 10,
    },
    todays_lessons: todays,
    upcoming_exams: exams.map((e) => ({
      exam_id: e.id,
      exam_name: e.title,
      group_name: e.group_name || "Multiple",
      date: e.start_date ? String(e.start_date).replace("T", " ").slice(0, 16) : "Flexible",
      type: e.subject_name || "General",
    })),
    // Only measured values: no course-completion or homework tracking exists yet, so those stay null ("—" in the UI)
    progress_snapshot: {
      average_completion: null,
      attendance_percentage: await attendanceRate({ teacherId }),
      assignment_submission: null,
    },
    quick_notes: [],
  };
});

router.get("/groups", async (req) => {
  const groups = await activeGroups(await targetTeacherId(req));
  const ids = groups.map((g) => g.id);
  const counts = await activeStudentCounts(ids);
  const chats = new Set(
    ids.length ? (await db("conversations").where("type", enumValue("conversations", "type", "group")).whereIn("group_id", ids).select("group_id")).map((c) => c.group_id) : []
  );
  return groups.map((g) => ({
    id: g.id,
    name: g.name,
    subject_id: g.subject_id ?? null,
    subject_name: g.subject_name || "N/A",
    student_count: counts.get(g.id) || 0,
    max_students: g.max_students ?? 30,
    level: g.level || "N/A",
    schedule: g.days_of_week && g.start_time ? `${g.days_of_week} at ${g.start_time}` : null,
    days_of_week: g.days_of_week ?? null,
    start_time: g.start_time ?? null,
    end_time: g.end_time ?? null,
    progress_percentage: 0.0,
    has_group_chat: chats.has(g.id),
  }));
});

router.get("/groups/:groupId/students", async (req) => {
  const teacherId = await targetTeacherId(req);
  const group = await accessibleGroup(req, intParam(req.params.groupId, "group_id"), teacherId);
  return (await groupStudents(group.id)).map((s) => ({
    id: s.id,
    name: `${s.first_name} ${s.last_name}`,
    email: s.email,
    phone_number: s.phone_number,
    attendance_rate: 0.0,
    completion_rate: 0.0,
    last_activity: null,
  }));
});

router.get("/courses", async (req) => {
  const groups = await activeGroups(await targetTeacherId(req));
  const counts = await activeStudentCounts(groups.map((g) => g.id));
  const courses = new Map();
  for (const g of groups) {
    const subject = g.subject_name || "N/A";
    if (!courses.has(subject)) courses.set(subject, { subject, groups: [], total_students: 0 });
    const n = counts.get(g.id) || 0;
    courses.get(subject).groups.push({ id: g.id, name: g.name, level: g.level || "N/A", students: n });
    courses.get(subject).total_students += n;
  }
  return { courses: [...courses.values()], total_subjects: courses.size };
});

// ───────────────────────── materials ─────────────────────────

const materialResponse = (m) => ({
  id: m.id,
  title: m.title,
  description: m.description ?? null,
  file_path: m.file_path,
  file_name: m.file_name,
  file_type: m.file_type,
  file_size: m.file_size ?? null,
  group_id: m.group_id ?? null,
  group_name: m.group_name || "All Groups",
  created_at: m.created_at,
});

router.get("/materials", async (req) => {
  const rows = await db("materials as m").leftJoin("groups as g", "g.id", "m.group_id").where("m.teacher_id", await targetTeacherId(req)).orderBy("m.created_at", "desc").select("m.*", "g.name as group_name");
  return hydrateAll("materials", rows).map(materialResponse);
});

router.post("/materials", uploader({ maxMb: 200 }).single("file"), async (req) => {
  const teacherId = await targetTeacherId(req);
  const file = req.file;
  const title = req.body?.title;
  if (!title) throw validationError([["title", "Field required", "missing"]]);
  if (!file) throw validationError([["file", "Field required", "missing"]]);
  const ext = extOf(file.originalname);
  if (!ALLOWED_EXTENSIONS.includes(ext)) throw badRequest(`File type ${ext} not allowed`);
  const groupId = optInt(req.body.group_id);
  if (groupId) await accessibleGroup(req, groupId, teacherId);

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
  const safe = String(file.originalname).replace(/[^\w.-]/g, "_").replace(/^\.+/, "").slice(0, 150) || "file";
  const url = await saveUpload(file, "materials", { filename: `${stamp}_${safe}` });
  const m = await insert("materials", {
    title,
    description: req.body.description || null,
    // Stored without the leading slash, as the frontend prefixes the API origin
    file_path: url.startsWith("/") ? url.slice(1) : url,
    file_name: file.originalname,
    file_type: ext.slice(1),
    file_size: file.size,
    teacher_id: teacherId,
    group_id: groupId,
  });
  const group = groupId ? await findById("groups", groupId) : null;
  return materialResponse({ ...m, group_name: group?.name });
});

router.delete("/materials/:materialId", async (req) => {
  const teacherId = await targetTeacherId(req);
  const id = intParam(req.params.materialId, "material_id");
  let m = await findOne("materials", { id, teacher_id: teacherId });
  if (!m && isAdminOrHigher(req.user)) {
    const any = await findById("materials", id);
    const owner = any ? await findById("users", any.teacher_id) : null;
    if (owner && owner.institution_id === req.user.institution_id) m = any;
  }
  if (!m) throw notFound("Material not found or access denied");
  await deleteStored(m.file_path.startsWith("http") ? m.file_path : `/${m.file_path}`);
  await remove("materials", { id: m.id });
  return { message: "Material deleted successfully" };
});

// ───────────────────────── attendance ─────────────────────────

router.get("/attendance", async (req) => {
  const groups = await activeGroups(await targetTeacherId(req));
  const out = [];
  const present = enumValue("attendance", "status", "present");
  const counts = await activeStudentCounts(groups.map((g) => g.id));
  for (const g of groups) {
    const row = await db("attendance").where("group_id", g.id).select(db.raw("count(*) as total"), db.raw("sum(case when status = ? then 1 else 0 end) as present", [present])).first();
    const total = Number(row?.total || 0);
    out.push({ group_id: g.id, group_name: g.name, total_students: counts.get(g.id) || 0, attendance_rate: total ? Math.round((Number(row.present || 0) / total) * 1000) / 10 : 0 });
  }
  return { groups: out };
});

router.get("/groups/:groupId/attendance/history", async (req) => {
  const teacherId = await targetTeacherId(req);
  const group = await accessibleGroup(req, intParam(req.params.groupId, "group_id"), teacherId);
  const students = await groupStudents(group.id);
  const dateRows = await db("attendance").where("group_id", group.id).distinct("date").orderBy("date", "desc").limit(30);
  const dates = dateRows.map((d) => String(d.date).slice(0, 10)).sort();
  const map = new Map();
  if (dates.length) {
    for (const r of hydrateAll("attendance", await db("attendance").where("group_id", group.id).whereIn("date", dateRows.map((d) => d.date)))) {
      map.set(`${r.student_id}|${r.date}`, r.status);
    }
  }
  return {
    group_id: group.id,
    dates,
    students: students.map((s) => ({
      student_id: s.id,
      student_name: `${s.first_name} ${s.last_name}`,
      attendance: Object.fromEntries(dates.map((d) => [d, map.get(`${s.id}|${d}`) || "unmarked"])),
    })),
  };
});

router.get("/groups/:groupId/attendance", async (req) => {
  const teacherId = await targetTeacherId(req);
  const dateStr = req.query.date_str;
  if (!dateStr) throw validationError([["date_str", "Field required", "missing"]]);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) throw badRequest("Invalid date format. Use YYYY-MM-DD");
  const group = await accessibleGroup(req, intParam(req.params.groupId, "group_id"), teacherId);
  const students = await groupStudents(group.id);
  const existing = new Map(hydrateAll("attendance", await db("attendance").where({ group_id: group.id, date: dateStr })).map((r) => [r.student_id, r]));
  return {
    group_id: group.id,
    date: dateStr,
    records: students.map((s) => {
      const r = existing.get(s.id);
      // Unmarked students default to present
      return { student_id: s.id, student_name: `${s.first_name} ${s.last_name}`, status: r ? r.status : "present", remarks: r ? r.remarks : null };
    }),
  };
});

/** Save or update a whole group's attendance for one day. */
router.post("/attendance", async (req) => {
  const teacherId = await targetTeacherId(req);
  const d = validateBody(req.body, { group_id: "int", date: "string", records: "array" });
  const date = d.date.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw validationError([["date", "Input should be a valid date", "date_parsing"]]);
  const group = await accessibleGroup(req, Number(d.group_id), teacherId);
  const members = new Set((await db("group_students").where("group_id", group.id).select("student_id")).map((r) => r.student_id));

  for (const rec of d.records) {
    const studentId = optInt(rec?.student_id);
    const status = String(rec?.status || "").toLowerCase();
    if (studentId == null || !ATT_STATUSES.includes(status)) throw badRequest(`Invalid attendance record for student ${rec?.student_id}`);
    if (!members.has(studentId)) throw badRequest(`Student ${studentId} is not in this group`);
  }
  for (const rec of d.records) {
    const studentId = Number(rec.student_id);
    const status = String(rec.status).toLowerCase();
    const existing = await findOne("attendance", { group_id: group.id, date, student_id: studentId });
    if (existing) await update("attendance", { id: existing.id }, { status, remarks: rec.remarks ?? null });
    else await insert("attendance", { group_id: group.id, date, student_id: studentId, status, remarks: rec.remarks ?? null });
  }
  return { message: "Attendance saved successfully" };
});

// ───────────────────────── ratings ─────────────────────────

router.get("/rating", async (req) => {
  const teacherId = await targetTeacherId(req);
  const ratings = hydrateAll(
    "teacher_ratings",
    await db("teacher_ratings as r").leftJoin("users as u", "u.id", "r.rater_id").where("r.teacher_id", teacherId).orderBy("r.created_at", "desc").select("r.*", "u.first_name", "u.last_name")
  );
  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  for (const r of ratings) {
    if (distribution[r.rating] !== undefined) distribution[r.rating] += 1;
    sum += r.rating;
  }
  const awards = hydrateAll("teacher_awards", await db("teacher_awards").where("teacher_id", teacherId).orderBy("award_date", "desc"));
  return {
    overall_rating: ratings.length ? Math.round((sum / ratings.length) * 10) / 10 : 0,
    total_reviews: ratings.length,
    distribution,
    recent_feedback: ratings.slice(0, 10).map((r) => ({
      id: r.id,
      student_name: r.first_name != null ? `${r.first_name} ${r.last_name}` : "Anonymous",
      rating: r.rating,
      comment: r.comment,
      date: r.created_at ? String(r.created_at).slice(0, 10) : null,
    })),
    awards: awards.map((a) => ({ id: a.id, title: a.award_title, date: a.award_date ? String(a.award_date).slice(0, 10) : null, certificate_url: a.certificate_url })),
  };
});

// ───────────────────────── lessons & planner ─────────────────────────

const lessonResponse = (l) => ({
  id: l.id,
  title: l.title,
  description: l.description ?? null,
  lesson_date: l.lesson_date,
  group_id: l.group_id,
  group_name: l.group_name || "",
  created_at: l.created_at,
});

const lessonsOf = (teacherId) =>
  db("lessons as l").leftJoin("groups as g", "g.id", "l.group_id").where("l.teacher_id", teacherId).select("l.*", "g.name as group_name");

router.get("/lessons", async (req) => {
  const rows = await lessonsOf(await targetTeacherId(req)).orderBy("l.lesson_date", "desc");
  return hydrateAll("lessons", rows).map(lessonResponse);
});

router.post("/lessons", async (req) => {
  const teacherId = await targetTeacherId(req);
  const d = validateBody(req.body, { title: "string", description: "string?", lesson_date: "string", group_id: "int" });
  const group = await accessibleGroup(req, Number(d.group_id), teacherId);
  const l = await insert("lessons", {
    title: d.title,
    description: d.description ?? null,
    lesson_date: d.lesson_date.slice(0, 10),
    group_id: group.id,
    teacher_id: group.teacher_id === teacherId ? teacherId : group.teacher_id ?? teacherId,
  });
  return lessonResponse({ ...l, group_name: group.name });
});

router.delete("/lessons/:lessonId", async (req) => {
  const l = await findById("lessons", intParam(req.params.lessonId, "lesson_id"));
  if (!l) throw notFound("Lesson not found");
  if (l.teacher_id !== req.user.id) {
    const owner = await findById("users", l.teacher_id);
    if (!(isAdminOrHigher(req.user) && owner?.institution_id === req.user.institution_id)) throw forbidden("Access denied");
  }
  await remove("lessons", { id: l.id });
  return { message: "Lesson deleted successfully" };
});

router.get("/planner", async (req) => {
  const teacherId = await targetTeacherId(req);
  const groups = await activeGroups(teacherId);
  let q = lessonsOf(teacherId).orderBy("l.lesson_date", "asc");
  if (req.query.start_date) q = q.where("l.lesson_date", ">=", String(req.query.start_date).slice(0, 10));
  if (req.query.end_date) q = q.where("l.lesson_date", "<=", String(req.query.end_date).slice(0, 10));
  const lessons = hydrateAll("lessons", await q);
  return {
    schedule: groups
      .filter((g) => g.days_of_week)
      .map((g) => ({ type: "group_schedule", group_id: g.id, group_name: g.name, subject: g.subject_name || "", days: g.days_of_week, time: g.start_time ?? null, recurring: true })),
    planned_lessons: lessons.map((l) => ({ id: l.id, title: l.title, description: l.description, date: String(l.lesson_date), group_id: l.group_id, group_name: l.group_name || "" })),
    planned_exams: [],
    notes: [],
  };
});

// ───────────────────────── profile ─────────────────────────

router.get("/profile", async (req) => {
  const t = req.user;
  const groups = await activeGroups(t.id);
  const counts = await activeStudentCounts(groups.map((g) => g.id));
  const avg = await db("teacher_ratings").where("teacher_id", t.id).avg({ a: "rating" }).first();
  return {
    id: t.id,
    first_name: t.first_name,
    last_name: t.last_name || "",
    email: t.email,
    phone: t.phone_number,
    address: t.address,
    bio: t.bio,
    avatar: t.avatar,
    employee_id: t.employee_id,
    join_date: t.created_at,
    status: t.status || "active",
    department: t.department,
    stats: {
      total_groups: groups.length,
      total_students: [...counts.values()].reduce((s, n) => s + n, 0),
      average_rating: avg?.a ? Math.round(Number(avg.a) * 10) / 10 : 4.5,
    },
  };
});

router.put("/profile", async (req) => {
  const d = validateBody(req.body, { first_name: "string", last_name: "string", email: "string?", phone: "string", address: "string?", bio: "string?" });
  const phone = normalizePhone(d.phone);
  const email = d.email?.trim() || null;
  if (await db("users").where("phone_number", phone).whereNot("id", req.user.id).first("id")) throw badRequest("Phone number already in use");
  if (email && (await db("users").whereRaw("lower(email) = ?", [email.toLowerCase()]).whereNot("id", req.user.id).first("id"))) throw badRequest("Email already in use");
  await update("users", { id: req.user.id }, { first_name: d.first_name, last_name: d.last_name, email, phone_number: phone, address: d.address ?? null, bio: d.bio ?? null });
  return { message: "Profile updated successfully", teacher: { id: req.user.id, first_name: d.first_name, last_name: d.last_name, email, phone_number: phone } };
});

router.post("/change-password", async (req) => {
  const d = validateBody(req.body, { current_password: "string", new_password: "string" });
  if (!verifyPassword(d.current_password, req.user.password_hash)) throw badRequest("Current password is incorrect");
  if (d.new_password.length < 6) throw badRequest("New password must be at least 6 characters");
  await update("users", { id: req.user.id }, { password_hash: hashPassword(d.new_password) });
  await recordAudit("password.changed", { req, user: req.user, actor: req.user });
  return { message: "Password changed successfully" };
});

export default router;
