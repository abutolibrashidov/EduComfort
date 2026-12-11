/** Private school module: academic years, grade levels, classes (sinflar), timetables (dars jadvali). */
import { createRouter, status } from "../lib/router.js";
import { db, findOne, hydrateAll, insert, update, updateById, remove, where, enumValue, ilike } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt, paging, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";
import { PUBLIC_USER_FIELDS } from "../services/groups.js";
import { classSize, currentAcademicYear, enrollInClass, gradeLevelFor } from "../services/school.js";

const SCHOOL_ADMIN_ROLES = ["super_admin", "admin", "platform_owner", "school_owner", "school_principal", "school_registrar", "institution_admin"];
const CLASS_ADMIN_ROLES = ["super_admin", "admin", "school_owner", "school_principal", "school_registrar", "institution_admin"];

function requireSchoolAdmin(req, _res, next) {
  if (!SCHOOL_ADMIN_ROLES.includes(req.user.role)) return next(forbidden("Admin access required"));
  next();
}
const requireClassAdmin = (user) => {
  if (!CLASS_ADMIN_ROLES.includes(user.role)) throw forbidden("Ruxsat etilmagan foydalanuvchi");
};

const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v);

// ───────────────────────── /academic-years ─────────────────────────

export const academicYears = createRouter();
academicYears.use(requireUser, requireSchoolAdmin);

academicYears.get("/", async (req) => {
  if (!req.user.institution_id) return [];
  const years = hydrateAll("academic_years", await db("academic_years").where("institution_id", req.user.institution_id).orderBy("start_date", "desc"));
  return years.map((y) => pick(y, ["id", "name", "start_date", "end_date", "is_active"]));
});

async function deactivateYears(institutionId) {
  await db("academic_years").where({ institution_id: institutionId }).update(where("academic_years", { is_active: false }));
}

academicYears.post("/", async (req, res) => {
  const institutionId = req.user.institution_id;
  if (!institutionId) throw badRequest("No institution associated");
  const d = validateBody(req.body, { name: "string", start_date: "string", end_date: "string", is_active: "bool?" });
  if (!isDate(d.start_date) || !isDate(d.end_date)) throw validationError([["start_date", "Input should be a valid date", "date_parsing"]]);
  if (d.is_active) await deactivateYears(institutionId);
  const y = await insert("academic_years", {
    institution_id: institutionId, name: d.name, start_date: d.start_date, end_date: d.end_date, is_active: Boolean(d.is_active),
  });
  return status(res, 201, { id: y.id, name: y.name });
});

academicYears.put("/:yearId", async (req) => {
  const y = await findOne("academic_years", { id: intParam(req.params.yearId, "year_id"), institution_id: req.user.institution_id });
  if (!y) throw notFound("Academic year not found");
  const b = req.body || {};
  if (b.is_active) await deactivateYears(req.user.institution_id);
  const patch = {};
  for (const k of ["name", "start_date", "end_date", "is_active"]) if (b[k] != null) patch[k] = b[k];
  await update("academic_years", { id: y.id }, patch);
  return { message: "Updated" };
});

academicYears.delete("/:yearId", async (req) => {
  const y = await findOne("academic_years", { id: intParam(req.params.yearId, "year_id"), institution_id: req.user.institution_id });
  if (!y) throw notFound("Academic year not found");
  await remove("terms", { academic_year_id: y.id });
  await remove("academic_years", { id: y.id });
  return { message: "Deleted" };
});

// ───────────────────────── /grade-levels ─────────────────────────

export const gradeLevels = createRouter();
gradeLevels.use(requireUser, requireSchoolAdmin);

gradeLevels.get("/", async (req) => {
  if (!req.user.institution_id) return [];
  const rows = await db("grade_levels").where("institution_id", req.user.institution_id).orderBy("sequence");
  return hydrateAll("grade_levels", rows).map((g) => pick(g, ["id", "name", "sequence", "monthly_fee"]));
});

gradeLevels.post("/", async (req, res) => {
  if (!req.user.institution_id) throw badRequest("No institution");
  const d = validateBody(req.body, { name: "string", sequence: "int", monthly_fee: "numeric?" });
  const g = await insert("grade_levels", {
    institution_id: req.user.institution_id,
    name: d.name,
    sequence: Number(d.sequence),
    monthly_fee: d.monthly_fee != null ? Number(d.monthly_fee) : null,
  });
  return status(res, 201, { id: g.id, name: g.name });
});

gradeLevels.put("/:gradeId", async (req) => {
  const g = await findOne("grade_levels", { id: intParam(req.params.gradeId, "grade_id"), institution_id: req.user.institution_id });
  if (!g) throw notFound("Grade level not found");
  const b = req.body || {};
  const patch = {};
  if (b.name != null) patch.name = b.name;
  if (b.sequence != null) patch.sequence = optInt(b.sequence);
  if (b.monthly_fee != null) patch.monthly_fee = Number(b.monthly_fee);
  await update("grade_levels", { id: g.id }, patch);
  return { message: "Updated" };
});

gradeLevels.delete("/:gradeId", async (req) => {
  const g = await findOne("grade_levels", { id: intParam(req.params.gradeId, "grade_id"), institution_id: req.user.institution_id });
  if (!g) throw notFound("Grade level not found");
  await remove("grade_levels", { id: g.id });
  return { message: "Deleted" };
});

// ───────────────────────── /school_classes ─────────────────────────

export const schoolClasses = createRouter();
schoolClasses.use(requireUser);

const CLASS_FIELDS = ["id", "name", "max_students", "status", "academic_year_id", "grade_level_id", "homeroom_teacher_id", "institution_id", "current_students", "teacher"];

async function classResponse(cls) {
  const current = Number((await db("enrollments").where("school_class_id", cls.id).count({ c: "*" }).first())?.c || 0);
  const teacher = cls.homeroom_teacher_id
    ? await db("users").where("id", cls.homeroom_teacher_id).first("id", "first_name", "last_name", "phone_number", "email", "avatar")
    : null;
  return pick({ ...cls, current_students: current, teacher: teacher || null }, CLASS_FIELDS);
}

function parseClass(body, { create }) {
  const b = body && typeof body === "object" ? body : {};
  const out = {};
  const errors = [];
  if (b.name !== undefined && b.name !== null) {
    if (typeof b.name !== "string" || b.name.length > 50) errors.push(["name", "String should have at most 50 characters", "string_too_long"]);
    else out.name = b.name;
  } else if (create) errors.push(["name", "Field required", "missing"]);
  for (const k of ["max_students", "academic_year_id", "grade_level_id", "homeroom_teacher_id"]) {
    if (b[k] === undefined || b[k] === null) continue;
    const n = optInt(b[k]);
    if (n === null) errors.push([k, "Input should be a valid integer", "int_type"]);
    else out[k] = n;
  }
  if (out.name !== undefined) {
    out.name = out.name.trim();
    if (!out.name) errors.push(["name", "String should have at least 1 character", "string_too_short"]);
  }
  if (out.max_students != null && (out.max_students < 1 || out.max_students > 200)) {
    errors.push(["max_students", "Input should be between 1 and 200", "range"]);
  }
  if (create) {
    out.max_students ??= 30;
    out.status = b.status ?? "active";
  } else if (b.status != null) out.status = b.status;
  if (errors.length) throw validationError(errors);
  return out;
}

/** Academic year, grade level and homeroom teacher must belong to the admin's own school. */
async function checkClassLinks(institutionId, data) {
  if (data.academic_year_id != null && !(await findOne("academic_years", { id: data.academic_year_id, institution_id: institutionId }))) {
    throw notFound("O'quv yili topilmadi");
  }
  if (data.grade_level_id != null && !(await findOne("grade_levels", { id: data.grade_level_id, institution_id: institutionId }))) {
    throw notFound("Sinf darajasi topilmadi");
  }
  if (data.homeroom_teacher_id != null && !(await findOne("users", { id: data.homeroom_teacher_id, institution_id: institutionId }))) {
    throw notFound("O'qituvchi topilmadi");
  }
}

/** One "5-A" per academic year (the table has a unique key on it): say so instead of failing with a 500. */
async function requireFreeName(institutionId, academicYearId, name, exceptId = null) {
  let q = db("school_classes").where({ institution_id: institutionId, academic_year_id: academicYearId }).whereRaw("lower(name) = ?", [name.toLowerCase()]);
  if (exceptId) q = q.whereNot("id", exceptId);
  if (await q.first("id")) throw badRequest(`"${name}" nomli sinf bu o'quv yilida allaqachon bor`);
}

schoolClasses.post("/", async (req) => {
  requireClassAdmin(req.user);
  const institutionId = req.user.institution_id;
  if (!institutionId) throw badRequest("No institution associated");
  const data = parseClass(req.body, { create: true });
  await checkClassLinks(institutionId, data);
  // Only a name is needed: the year defaults to the current one and the grade comes from the name ("5-A" → 5-sinf)
  data.academic_year_id ??= (await currentAcademicYear(institutionId)).id;
  data.grade_level_id ??= (await gradeLevelFor(institutionId, data.name)).id;
  await requireFreeName(institutionId, data.academic_year_id, data.name);
  return classResponse(await insert("school_classes", { ...data, institution_id: institutionId }));
});

schoolClasses.get("/", async (req) => {
  const { skip, limit } = paging(req.query, { limit: 100, max: 100 });
  let q = db("school_classes").where("institution_id", req.user.institution_id);
  if (req.query.search) q = q.whereRaw(...ilike("name", req.query.search));
  const ay = optInt(req.query.academic_year_id);
  if (ay) q = q.where("academic_year_id", ay);
  const gl = optInt(req.query.grade_level_id);
  if (gl) q = q.where("grade_level_id", gl);
  const rows = hydrateAll("school_classes", await q.orderBy("name").offset(skip).limit(limit));
  const out = [];
  for (const c of rows) out.push(await classResponse(c));
  return out;
});

async function ownClass(req) {
  const cls = await findOne("school_classes", { id: intParam(req.params.classId, "class_id"), institution_id: req.user.institution_id });
  if (!cls) throw notFound("Sinf topilmadi");
  return cls;
}

schoolClasses.get("/:classId", async (req) => classResponse(await ownClass(req)));

schoolClasses.put("/:classId", async (req) => {
  requireClassAdmin(req.user);
  const cls = await ownClass(req);
  const data = parseClass(req.body, { create: false });
  await checkClassLinks(req.user.institution_id, data);
  if (data.name !== undefined || data.academic_year_id != null) {
    await requireFreeName(req.user.institution_id, data.academic_year_id ?? cls.academic_year_id, data.name ?? cls.name, cls.id);
  }
  return classResponse(await updateById("school_classes", cls.id, data));
});

schoolClasses.delete("/:classId", async (req) => {
  requireClassAdmin(req.user);
  const cls = await ownClass(req);
  await db("enrollments").where("school_class_id", cls.id).update({ school_class_id: null });
  await remove("timetables", { school_class_id: cls.id });
  await remove("school_classes", { id: cls.id });
  return { message: "Sinf o'chirildi" };
});

schoolClasses.get("/:classId/students", async (req) => {
  const cls = await ownClass(req);
  const rows = await db("users as u")
    .join("enrollments as e", "e.student_id", "u.id")
    .where({ "e.school_class_id": cls.id, "e.institution_id": req.user.institution_id })
    .orderBy("u.first_name")
    .select(PUBLIC_USER_FIELDS.map((f) => `u.${f}`));
  return hydrateAll("users", rows);
});

schoolClasses.post("/:classId/students", async (req) => {
  requireClassAdmin(req.user);
  const cls = await ownClass(req);
  const studentId = optInt(req.body?.student_id);
  if (studentId == null) throw validationError([["student_id", "Field required", "missing"]]);
  const student = await findOne("users", { id: studentId, institution_id: req.user.institution_id });
  if (!student) throw notFound("O'quvchi topilmadi");
  if (await findOne("enrollments", { student_id: studentId, school_class_id: cls.id })) throw badRequest("O'quvchi allaqachon shu sinfda");
  if ((await classSize(cls.id)) >= (cls.max_students ?? 30)) throw badRequest("Sinf to'lgan");
  await enrollInClass(cls, studentId);
  return { message: "O'quvchi sinfga qo'shildi" };
});

/** Monthly fees of the class's students, in the shape the group fee list uses (SinfPayments page). */
schoolClasses.get("/:classId/fees", async (req) => {
  requireClassAdmin(req.user);
  const cls = await ownClass(req);
  const rows = await db("monthly_fees as f")
    .leftJoin("users as u", "u.id", "f.student_id")
    .whereIn("f.student_id", db("enrollments").where("school_class_id", cls.id).select("student_id"))
    .where("f.institution_id", req.user.institution_id)
    .whereNull("f.group_id")
    .orderBy([{ column: "f.year", order: "desc" }, { column: "f.month", order: "desc" }])
    .select("f.*", "u.first_name", "u.last_name", "u.phone_number");
  return hydrateAll("monthly_fees", rows).map((f) => ({
    id: f.id,
    student_id: f.student_id,
    student: f.first_name != null ? { id: f.student_id, first_name: f.first_name, last_name: f.last_name, phone_number: f.phone_number || "" } : null,
    amount: f.amount,
    month: f.month,
    year: f.year,
    status: f.status,
    due_date: f.due_date || null,
    paid_at: f.paid_at || null,
    payment_id: f.payment_id,
    notes: f.notes,
  }));
});

schoolClasses.delete("/:classId/students/:studentId", async (req) => {
  requireClassAdmin(req.user);
  const enrollment = await findOne("enrollments", {
    school_class_id: intParam(req.params.classId, "class_id"),
    student_id: intParam(req.params.studentId, "student_id"),
    institution_id: req.user.institution_id,
  });
  if (!enrollment) throw notFound("O'quvchi bu sinfda topilmadi");
  await update("enrollments", { id: enrollment.id }, { school_class_id: null });
  return { message: "O'quvchi sinfdan chiqarildi" };
});

// ───────────────────────── /timetables ─────────────────────────

export const timetables = createRouter();
timetables.use(requireUser);

const TT_FIELDS = ["id", "day_of_week", "start_time", "end_time", "room_number", "school_class_id", "subject_id", "teacher_id", "institution_id", "subject_name", "teacher_name"];
const DAYS = ["Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba", "Yakshanba"];

async function timetableResponse(rows) {
  const subjectIds = [...new Set(rows.map((r) => r.subject_id).filter(Boolean))];
  const teacherIds = [...new Set(rows.map((r) => r.teacher_id).filter(Boolean))];
  const subjects = new Map((subjectIds.length ? await db("subjects").whereIn("id", subjectIds).select("id", "name") : []).map((s) => [s.id, s.name]));
  const teachers = new Map(
    (teacherIds.length ? await db("users").whereIn("id", teacherIds).select("id", "first_name", "last_name") : []).map((t) => [t.id, `${t.first_name} ${t.last_name}`])
  );
  return rows.map((r) => pick({ ...r, subject_name: subjects.get(r.subject_id) ?? null, teacher_name: teachers.get(r.teacher_id) ?? null }, TT_FIELDS));
}

function parseTimetable(body, { create }) {
  const b = body && typeof body === "object" ? body : {};
  const out = {};
  const errors = [];
  if (b.day_of_week != null) {
    if (!DAYS.includes(b.day_of_week) && !/^(MON|TUES|WEDNES|THURS|FRI|SATUR|SUN)DAY$/i.test(b.day_of_week)) errors.push(["day_of_week", `Input should be one of ${DAYS.join(", ")}`, "enum"]);
    out.day_of_week = b.day_of_week;
  }
  for (const k of ["start_time", "end_time"]) {
    if (b[k] == null) continue;
    if (!/^\d{1,2}:\d{2}/.test(String(b[k]))) errors.push([k, "Input should be in a valid time format", "time_parsing"]);
    else out[k] = b[k];
  }
  if (b.room_number !== undefined) out.room_number = b.room_number;
  for (const k of ["school_class_id", "subject_id", "teacher_id"]) {
    if (b[k] == null) continue;
    const n = optInt(b[k]);
    if (n === null) errors.push([k, "Input should be a valid integer", "int_type"]);
    else out[k] = n;
  }
  if (create) {
    for (const k of ["day_of_week", "start_time", "end_time", "school_class_id", "subject_id", "teacher_id"]) {
      if (out[k] == null) errors.push([k, "Field required", "missing"]);
    }
  }
  if (errors.length) throw validationError(errors);
  return out;
}

timetables.post("/", async (req) => {
  requireClassAdmin(req.user);
  const t = await insert("timetables", { ...parseTimetable(req.body, { create: true }), institution_id: req.user.institution_id });
  return (await timetableResponse([t]))[0];
});

timetables.get("/", async (req) => {
  let q = db("timetables").where("institution_id", req.user.institution_id);
  const sc = optInt(req.query.school_class_id);
  if (sc) q = q.where("school_class_id", sc);
  const t = optInt(req.query.teacher_id);
  if (t) q = q.where("teacher_id", t);
  if (req.query.day_of_week) q = q.where("day_of_week", enumValue("timetables", "day_of_week", req.query.day_of_week));
  const rows = hydrateAll("timetables", await q);
  // Monday-first order, then by start time
  rows.sort((a, b) => DAYS.indexOf(a.day_of_week) - DAYS.indexOf(b.day_of_week) || String(a.start_time).localeCompare(String(b.start_time)));
  return timetableResponse(rows);
});

async function ownTimetable(req) {
  const t = await findOne("timetables", { id: intParam(req.params.timetableId, "timetable_id"), institution_id: req.user.institution_id });
  if (!t) throw notFound("Dars topilmadi");
  return t;
}

timetables.get("/:timetableId", async (req) => (await timetableResponse([await ownTimetable(req)]))[0]);

timetables.put("/:timetableId", async (req) => {
  requireClassAdmin(req.user);
  const t = await ownTimetable(req);
  const data = parseTimetable(req.body, { create: false });
  delete data.school_class_id;
  return (await timetableResponse([await updateById("timetables", t.id, data)]))[0];
});

timetables.delete("/:timetableId", async (req) => {
  requireClassAdmin(req.user);
  const t = await ownTimetable(req);
  await remove("timetables", { id: t.id });
  return { message: "Dars jadvaldan o'chirildi" };
});

