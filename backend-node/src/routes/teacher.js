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
import { notifyAttendance } from "../services/parentNotify.js";
import { saveUpload, deleteStored, uploader, extOf } from "../lib/storage.js";
import { hhmm, localDate, localTime, weekdayOf } from "../lib/time.js";
import { teacherClasses, timetableSlots } from "../services/school.js";

const router = createRouter();
router.use(requireUser);

const TEACHER_ROLES = ["teacher", "school_teacher", "admin", "super_admin", "school_owner", "school_principal", "institution_admin", "platform_owner"];
const ALLOWED_EXTENSIONS = [".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".mp4", ".avi", ".png", ".jpg", ".jpeg"];
const ATT_STATUSES = ["present", "absent", "late", "excused"];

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

/**
 * Attendance as a whole percent per `column` value (group_id or student_id) over the rows `scope` selects:
 * "present" and "late" count as attended, the same rule as the admin and student dashboards (services/stats.js).
 * Keys with no marks yet are absent from the map, so the UI can show "—" instead of an invented 0%.
 */
async function attendanceRates(column, scope) {
  const attended = [enumValue("attendance", "status", "present"), enumValue("attendance", "status", "late")];
  const rows = await scope(db("attendance"))
    .groupBy(column)
    .select(column, db.raw("count(*) as total"), db.raw("sum(case when status in (?, ?) then 1 else 0 end) as attended", attended));
  return new Map(rows.filter((r) => Number(r.total) > 0).map((r) => [r[column], Math.trunc((Number(r.attended) / Number(r.total)) * 100)]));
}

const CALENDAR_DAYS = 8; // today plus a full week, so a group that meets once a week always has its next lesson in range

/**
 * Every lesson of the CALENDAR_DAYS days from today (local time), in order: lessons planned for a group
 * on a date, plus each group's regular weekly slot (days_of_week + start_time) on its other days.
 */
function lessonCalendar(groups, planned, now) {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const entry = (g, groupId, date, topic) => ({
    group_id: groupId,
    group_name: g?.name || "",
    subject: g?.subject_name || "",
    time: g?.start_time || "TBD",
    end_time: g?.end_time || null,
    topic,
    lesson_date: date,
  });
  const calendar = [];
  for (let i = 0; i < CALENDAR_DAYS; i++) {
    const date = localDate(now, i);
    const weekday = weekdayOf(date);
    const plannedThatDay = planned.filter((l) => l.lesson_date === date);
    const day = plannedThatDay.map((l) => entry(byId.get(l.group_id), l.group_id, date, l.title));
    const plannedGroups = new Set(plannedThatDay.map((l) => l.group_id));
    for (const g of groups) {
      const meets = String(g.days_of_week || "").split(",").map((d) => d.trim()).includes(weekday);
      if (meets && !plannedGroups.has(g.id)) day.push(entry(g, g.id, date, null));
    }
    // By start time; lessons without one ("TBD") last
    day.sort((a, b) => (hhmm(a.time) ?? "~").localeCompare(hhmm(b.time) ?? "~"));
    calendar.push(...day);
  }
  return calendar;
}

router.get("/dashboard", async (req) => {
  const teacherId = await targetTeacherId(req);
  const groups = await activeGroups(teacherId);
  const groupIds = groups.map((g) => g.id);
  const counts = await activeStudentCounts(groupIds);
  // A school teacher's lessons come from the school timetable (dars jadvali), not from groups
  const teacher = teacherId === req.user.id ? req.user : await findById("users", teacherId);
  const slots = await timetableSlots(teacher?.institution_id, { teacherId });
  const school = await teacherClasses(teacher?.institution_id, teacherId);

  const now = new Date();
  const today = localDate(now);
  const nowTime = localTime(now);
  const lessons = hydrateAll(
    "lessons",
    await db("lessons").where("teacher_id", teacherId).where("lesson_date", ">=", today).where("lesson_date", "<", localDate(now, CALENDAR_DAYS)).orderBy("lesson_date")
  );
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

  const calendar = lessonCalendar([...groups, ...slots], lessons, now);
  // The first day that has lessons (today, when there are any): the day list on the dashboard
  const todays = calendar.filter((l) => l.lesson_date === calendar[0].lesson_date);
  // Lessons that have not started yet, soonest first. A lesson that began at 14:00 is not "next" at 14:26.
  const upcoming = calendar.filter((l) => {
    if (l.lesson_date > today) return true;
    const start = hhmm(l.time);
    return start !== null && start > nowTime;
  });
  const weekEnd = localDate(now, 7);

  return {
    kpis: {
      // Classes a school teacher leads or teaches count like groups
      total_groups: groups.length + school.classIds.length,
      total_students: [...counts.values()].reduce((s, n) => s + n, 0) + school.studentIds.length,
      active_courses: groups.filter((g) => g.status === "active").length + school.classIds.length,
      // Group timetable lessons count too, not only the ones planned in the planner
      upcoming_lessons: upcoming.filter((l) => l.lesson_date < weekEnd).length,
      upcoming_exams: exams.length,
      average_rating: Math.round(Number(avg?.a || 0) * 10) / 10,
    },
    todays_lessons: todays,
    // The first entry is the next lesson; the rest let the page move on by itself as the day goes by
    next_lessons: upcoming.filter((l) => hhmm(l.time) !== null).slice(0, 30),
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
  const attendance = ids.length ? await attendanceRates("group_id", (q) => q.whereIn("group_id", ids)) : new Map();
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
    // Nothing measures course progress yet, so no invented 0%; attendance is the real figure
    progress_percentage: null,
    attendance_rate: attendance.get(g.id) ?? null,
    has_group_chat: chats.has(g.id),
  }));
});

router.get("/school-classes", async (req) => {
  const teacherId = await targetTeacherId(req);
  const teacher = await findById("users", teacherId);
  const { classIds } = await teacherClasses(teacher?.institution_id, teacherId);
  if (!classIds.length) return [];
  const classes = hydrateAll("school_classes", await db("school_classes").whereIn("id", classIds).orderBy("name"));
  const out = [];
  for (const cls of classes) {
    const students = hydrateAll("users", await db("users as u")
      .join("enrollments as e", "e.student_id", "u.id")
      .where({ "e.school_class_id": cls.id, "e.institution_id": cls.institution_id })
      .orderBy("u.first_name")
      .select("u.id", "u.first_name", "u.last_name", "u.phone_number"));
    const subjectQuery = db("timetables as t")
      .join("subjects as s", "s.id", "t.subject_id")
      .where({ "t.school_class_id": cls.id, "t.institution_id": cls.institution_id })
      .where("t.teacher_id", teacherId)
      .orderBy("s.name").select("s.id", "s.name").distinct();
    // Subjects this teacher grades here; a homeroom teacher still sees every subject in the journal
    const subjects = await subjectQuery;
    out.push({
      id: cls.id,
      name: cls.name,
      role: cls.homeroom_teacher_id === teacherId ? "homeroom" : "teacher",
      student_count: students.length,
      students: students.map((s) => ({ id: s.id, student_id: s.id, first_name: s.first_name, last_name: s.last_name, student_name: `${s.first_name} ${s.last_name || ""}`.trim(), phone_number: s.phone_number || "" })),
      subjects,
    });
  }
  // The teacher's own (homeroom) class first
  return out.sort((a, b) => (a.role === "homeroom" ? 0 : 1) - (b.role === "homeroom" ? 0 : 1));
});

router.get("/groups/:groupId/students", async (req) => {
  const teacherId = await targetTeacherId(req);
  const group = await accessibleGroup(req, intParam(req.params.groupId, "group_id"), teacherId);
  const attendance = await attendanceRates("student_id", (q) => q.where("group_id", group.id));
  return (await groupStudents(group.id)).map((s) => ({
    id: s.id,
    name: `${s.first_name} ${s.last_name}`,
    email: s.email,
    phone_number: s.phone_number,
    // Marks in this group only; null until the teacher has taken attendance
    attendance_rate: attendance.get(s.id) ?? null,
    completion_rate: null,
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
  const ids = groups.map((g) => g.id);
  const counts = await activeStudentCounts(ids);
  // Same rule as every other attendance figure: late still counts as attended
  const rates = ids.length ? await attendanceRates("group_id", (q) => q.whereIn("group_id", ids)) : new Map();
  return {
    groups: groups.map((g) => ({ group_id: g.id, group_name: g.name, total_students: counts.get(g.id) || 0, attendance_rate: rates.get(g.id) ?? 0 })),
  };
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
  const changes = [];
  for (const rec of d.records) {
    const studentId = Number(rec.student_id);
    const status = String(rec.status).toLowerCase();
    const existing = await findOne("attendance", { group_id: group.id, date, student_id: studentId });
    if (existing) await update("attendance", { id: existing.id }, { status, remarks: rec.remarks ?? null });
    else await insert("attendance", { group_id: group.id, date, student_id: studentId, status, remarks: rec.remarks ?? null });
    // Parents hear about a new mark or a changed one, not about saving the same register again
    if (existing?.status !== status) changes.push({ studentId, groupId: group.id, date, status });
  }
  notifyAttendance(changes);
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
      // Real average only: 0 until students have rated (the rating page shows the same number)
      average_rating: avg?.a ? Math.round(Number(avg.a) * 10) / 10 : 0,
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
