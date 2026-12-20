/**
 * School class journal (sinf kundaligi): daily attendance, daily marks, quarter and annual grades.
 *
 * Who may do what, as in an ordinary school:
 * - school leadership / admins: everything, in every class;
 * - the homeroom teacher (sinf rahbari): the class's attendance and every subject's marks and results (read),
 *   plus marks in the subjects they teach there;
 * - a subject teacher: only the marks and quarter/annual grades of the subjects they teach in that class.
 * A closed quarter (terms.is_closed) is locked for teachers; the director reopens it if a mark must change.
 */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, updateById, remove, enumValue } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isAdminOrHigher, isPlatformOwner, isTeacher } from "../lib/permissions.js";
import { roundMark, termInInstitution } from "../services/schoolTerms.js";
import { localDate } from "../lib/time.js";

const router = createRouter();
router.use(requireUser);

const STATUSES = ["present", "absent", "late", "excused"];
const STATUS_OUT = { PRESENT: "present", ABSENT: "absent", LATE: "late", EXCUSED: "excused" };
const statusOut = (v) => STATUS_OUT[v] || (STATUSES.includes(v) ? v : "present");

function parseStatus(value) {
  const s = String(value ?? "present").toLowerCase();
  if (!STATUSES.includes(s)) throw validationError([["status", `Input should be ${STATUSES.map((x) => `'${x}'`).join(", ")}`, "enum"]]);
  return s;
}

const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.slice(0, 10));
const dateOf = (v, fallback) => (isDate(v) ? String(v).slice(0, 10) : fallback);
const day = (v) => String(v ?? "").slice(0, 10);
const round2 = (n) => Math.round(n * 100) / 100;
const avg = (values) => (values.length ? round2(values.reduce((a, b) => a + b, 0) / values.length) : null);

async function ownClass(req) {
  const cls = await findById("school_classes", intParam(req.params.classId, "class_id"));
  if (!cls) throw notFound("Sinf topilmadi");
  if (!isPlatformOwner(req.user) && cls.institution_id !== req.user.institution_id) throw forbidden("Boshqa maktabning sinfiga ruxsat yo'q");
  return cls;
}

/** { admin, homeroom, subjectIds } of the current user in the class; subjectIds are the subjects they teach there. */
async function classAccess(req, cls) {
  if (isPlatformOwner(req.user) || isAdminOrHigher(req.user)) return { admin: true, homeroom: true, subjectIds: [] };
  if (isTeacher(req.user) && cls.institution_id === req.user.institution_id) {
    const homeroom = cls.homeroom_teacher_id === req.user.id;
    const subjectIds = (await db("timetables")
      .where({ institution_id: cls.institution_id, school_class_id: cls.id, teacher_id: req.user.id })
      .distinct().pluck("subject_id")).filter(Boolean);
    if (homeroom || subjectIds.length) return { admin: false, homeroom, subjectIds };
  }
  throw forbidden("Bu sinf ma'lumotlarini ko'rishga ruxsat yo'q");
}

function requireHomeroom(access) {
  if (!access.homeroom) throw forbidden("Bu bo'lim faqat sinf rahbari uchun: siz faqat o'z faningizdan baho qo'ya olasiz");
}

const canGradeSubject = (access, subjectId) => access.admin || access.subjectIds.includes(subjectId);

function requireGradeSubject(access, subjectId) {
  if (!canGradeSubject(access, subjectId)) throw forbidden("Bu fan bo'yicha baho qo'yishga ruxsat yo'q: dars jadvalida sizga biriktirilmagan");
}

const classStudents = async (cls) =>
  hydrateAll(
    "users",
    await db("users as u")
      .join("enrollments as e", "e.student_id", "u.id")
      .where({ "e.school_class_id": cls.id, "e.institution_id": cls.institution_id })
      .orderBy("u.first_name")
      .select("u.id", "u.first_name", "u.last_name", "u.phone_number")
  );

const studentName = (s) => `${s.first_name || ""} ${s.last_name || ""}`.trim() || "Noma'lum";

/** Subjects of the class (from its timetable; every school subject while the timetable is empty). */
async function classSubjects(cls) {
  const fromTimetable = await db("timetables as t")
    .join("subjects as s", "s.id", "t.subject_id")
    .where("t.school_class_id", cls.id).where("t.institution_id", cls.institution_id)
    .orderBy("s.name").select("s.id", "s.name").distinct();
  if (fromTimetable.length) return fromTimetable;
  return db("subjects").where("institution_id", cls.institution_id).orderBy("name").select("id", "name");
}

/** Subjects the user may see in the class, each with whether they may grade it. */
async function visibleSubjects(cls, access) {
  const all = await classSubjects(cls);
  return all
    .filter((s) => access.homeroom || access.subjectIds.includes(s.id))
    .map((s) => ({ id: s.id, name: s.name, can_grade: canGradeSubject(access, s.id) }));
}

const classTerms = async (cls) =>
  hydrateAll("terms", await db("terms").where({ institution_id: cls.institution_id, academic_year_id: cls.academic_year_id }).orderBy("sequence"));

const termOut = (t) => ({
  id: t.id, name: t.name, sequence: t.sequence, start_date: day(t.start_date), end_date: day(t.end_date),
  is_active: Boolean(t.is_active), is_closed: Boolean(t.is_closed),
});

async function classTerm(cls, termId) {
  const term = await termInInstitution(termId, cls.institution_id);
  if (!term || term.academic_year_id !== cls.academic_year_id) throw notFound("Chorak topilmadi");
  return term;
}

async function gradeLimit(institutionId) {
  const inst = await findById("institutions", institutionId);
  return String(inst?.grading_system || "").startsWith("100") ? 100 : 5;
}

async function ownGrade(req, cls) {
  const grade = await findById("school_grades", intParam(req.params.gradeId, "grade_id"));
  if (!grade || grade.school_class_id !== cls.id || grade.institution_id !== cls.institution_id) throw notFound("Baho topilmadi");
  return grade;
}

// ───────────────────────── attendance (sinf rahbari) ─────────────────────────

router.get("/:classId/attendance", async (req) => {
  const cls = await ownClass(req);
  requireHomeroom(await classAccess(req, cls));
  const date = dateOf(req.query.date, localDate());
  const rows = await db("daily_attendance")
    .where({ school_class_id: cls.id, institution_id: cls.institution_id, date })
    .select("student_id", "status", "note", "id");
  const byStudent = new Map(rows.map((r) => [r.student_id, r]));
  const students = (await classStudents(cls)).map((s) => {
    const rec = byStudent.get(s.id);
    return {
      student_id: s.id,
      student_name: studentName(s),
      phone_number: s.phone_number || "",
      status: rec ? statusOut(rec.status) : "present",
      note: rec?.note ?? null,
      record_id: rec?.id ?? null,
    };
  });
  return { class_id: cls.id, class_name: cls.name, date, saved: rows.length > 0, students };
});

router.post("/:classId/attendance", async (req, res) => {
  const cls = await ownClass(req);
  requireHomeroom(await classAccess(req, cls));
  const date = dateOf(req.body?.date, localDate());
  const records = req.body?.records;
  if (!Array.isArray(records)) throw validationError([["records", "Field required", "missing"]]);
  const known = new Set((await classStudents(cls)).map((s) => s.id));
  let saved = 0;
  for (const [i, entry] of records.entries()) {
    const studentId = optInt(entry?.student_id);
    if (studentId == null || !known.has(studentId)) throw validationError([[["records", i, "student_id"], "O'quvchi bu sinfda yo'q", "value_error"]]);
    const status = enumValue("daily_attendance", "status", parseStatus(entry.status));
    const patch = { status, note: entry.note ?? null, recorded_by_id: req.user.id };
    const existing = await findOne("daily_attendance", { school_class_id: cls.id, student_id: studentId, date });
    if (existing) await update("daily_attendance", { id: existing.id }, patch);
    else await insert("daily_attendance", { ...patch, institution_id: cls.institution_id, school_class_id: cls.id, student_id: studentId, date });
    saved += 1;
  }
  return status(res, 201, { message: `${saved} ta yo'qlama saqlandi`, count: saved, date });
});

async function attendanceSummary(cls, query = {}) {
  const studentId = optInt(query.student_id);
  let q = db("daily_attendance").where({ institution_id: cls.institution_id, school_class_id: cls.id });
  if (isDate(query.date_from)) q = q.where("date", ">=", String(query.date_from).slice(0, 10));
  if (isDate(query.date_to)) q = q.where("date", "<=", String(query.date_to).slice(0, 10));
  if (studentId) q = q.where("student_id", studentId);
  const rows = await q.select("student_id", "status");
  const students = await classStudents(cls);
  return students
    .filter((s) => !studentId || s.id === studentId)
    .map((s) => {
      const counts = { present: 0, absent: 0, late: 0, excused: 0 };
      for (const r of rows) if (r.student_id === s.id) counts[statusOut(r.status)] += 1;
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      return {
        student_id: s.id,
        student_name: studentName(s),
        total,
        ...counts,
        attendance_rate: total ? Math.round(((counts.present + counts.late) / total) * 1000) / 10 : 0,
      };
    });
}

router.get("/:classId/attendance/summary", async (req) => {
  const cls = await ownClass(req);
  requireHomeroom(await classAccess(req, cls));
  return attendanceSummary(cls, req.query);
});

router.get("/:classId/attendance/history", async (req) => {
  const cls = await ownClass(req);
  requireHomeroom(await classAccess(req, cls));
  let q = db("daily_attendance").where({ institution_id: cls.institution_id, school_class_id: cls.id });
  if (isDate(req.query.date_from)) q = q.where("date", ">=", String(req.query.date_from).slice(0, 10));
  if (isDate(req.query.date_to)) q = q.where("date", "<=", String(req.query.date_to).slice(0, 10));
  const rows = await q.orderBy("date").select("student_id", "date", "status");
  const dates = [...new Set(rows.map((r) => day(r.date)))].sort();
  const byStudent = new Map();
  for (const r of rows) byStudent.set(`${r.student_id}|${day(r.date)}`, statusOut(r.status));
  return {
    dates,
    students: (await classStudents(cls)).map((s) => ({
      student_id: s.id,
      student_name: studentName(s),
      attendance: Object.fromEntries(dates.map((d) => [d, byStudent.get(`${s.id}|${d}`) || null])),
    })),
  };
});

// ───────────────────────── daily marks (kundalik baholar) ─────────────────────────

router.get("/:classId/subjects", async (req) => {
  const cls = await ownClass(req);
  return visibleSubjects(cls, await classAccess(req, cls));
});

router.get("/:classId/grades", async (req) => {
  const cls = await ownClass(req);
  const access = await classAccess(req, cls);
  const subjects = await visibleSubjects(cls, access);
  const terms = await classTerms(cls);
  const asked = optInt(req.query.term_id);
  const termId = (terms.some((t) => t.id === asked) ? asked : null) || terms.find((t) => t.is_active)?.id || terms.find((t) => !t.is_closed)?.id || terms[0]?.id || null;
  const subjectId = optInt(req.query.subject_id);
  const visible = subjects.map((s) => s.id);
  let q = db("school_grades as g").leftJoin("subjects as s", "s.id", "g.subject_id")
    .where({ "g.school_class_id": cls.id, "g.institution_id": cls.institution_id })
    .whereIn("g.subject_id", visible.length ? visible : [0]);
  if (termId) q = q.where("g.term_id", termId);
  if (subjectId) q = q.where("g.subject_id", subjectId);
  const rows = await q.orderBy("g.grade_date").select("g.*", "s.name as subject_name");
  return {
    class_id: cls.id,
    class_name: cls.name,
    is_homeroom: access.homeroom,
    max_grade: await gradeLimit(cls.institution_id),
    terms: terms.map(termOut),
    subjects,
    term_id: termId,
    subject_id: subjectId,
    records: hydrateAll("school_grades", rows).map((r) => ({
      id: r.id, student_id: r.student_id, subject_id: r.subject_id, subject_name: r.subject_name || null,
      term_id: r.term_id, value: r.value, date: day(r.grade_date), comment: r.comment || null,
    })),
    students: (await classStudents(cls)).map((s) => ({ student_id: s.id, student_name: studentName(s) })),
  };
});

router.post("/:classId/grades", async (req, res) => {
  const cls = await ownClass(req);
  const access = await classAccess(req, cls);
  const b = req.body || {};
  const studentId = optInt(b.student_id);
  const subjectId = optInt(b.subject_id);
  const termId = optInt(b.term_id);
  const value = Number(b.value);
  const errors = [];
  if (studentId == null) errors.push(["student_id", "Field required", "missing"]);
  if (subjectId == null) errors.push(["subject_id", "Field required", "missing"]);
  if (termId == null) errors.push(["term_id", "Field required", "missing"]);
  const max = await gradeLimit(cls.institution_id);
  if (!Number.isFinite(value) || value < 1 || value > max) errors.push(["value", `Baho 1 dan ${max} gacha bo'lishi kerak`, "value_error"]);
  const date = dateOf(b.date, localDate());
  if (errors.length) throw validationError(errors);

  requireGradeSubject(access, subjectId);
  const term = await classTerm(cls, termId);
  if (term.is_closed) throw badRequest(`${term.name} yopilgan: baho qo'yib bo'lmaydi`);
  if (date < day(term.start_date) || date > day(term.end_date)) {
    throw badRequest(`Sana ${term.name} muddatiga (${day(term.start_date)} — ${day(term.end_date)}) to'g'ri kelmaydi`);
  }
  if (!(await findById("subjects", subjectId))) throw notFound("Fan topilmadi");
  const known = new Set((await classStudents(cls)).map((s) => s.id));
  if (!known.has(studentId)) throw notFound("O'quvchi bu sinfda yo'q");

  const existing = await findOne("school_grades", { school_class_id: cls.id, student_id: studentId, subject_id: subjectId, term_id: termId, grade_date: date });
  const data = { value, comment: b.comment ?? null, recorded_by_id: req.user.id };
  const grade = existing
    ? await updateById("school_grades", existing.id, data)
    : await insert("school_grades", {
        ...data, institution_id: cls.institution_id, school_class_id: cls.id,
        student_id: studentId, subject_id: subjectId, term_id: termId, grade_date: date,
      });
  return status(res, existing ? 200 : 201, grade);
});

router.delete("/:classId/grades/:gradeId", async (req) => {
  const cls = await ownClass(req);
  const access = await classAccess(req, cls);
  const grade = await ownGrade(req, cls);
  requireGradeSubject(access, grade.subject_id);
  const term = await classTerm(cls, grade.term_id);
  if (term.is_closed) throw badRequest(`${term.name} yopilgan: bahoni o'chirib bo'lmaydi`);
  await remove("school_grades", { id: grade.id });
  return { message: "Baho o'chirildi" };
});

// ───────────────────────── quarter and annual grades (chorak va yillik baholar) ─────────────────────────

/**
 * Per student and subject: each quarter's average of daily marks and its quarter grade, and the annual grade.
 * A quarter grade not set yet shows the average as a provisional value; the annual grade not set yet
 * is suggested as the rounded average of the quarter grades.
 */
async function subjectResults(cls, subjectIds) {
  const terms = await classTerms(cls);
  const ids = subjectIds.length ? subjectIds : [0];
  const marks = await db("school_grades").where({ school_class_id: cls.id, institution_id: cls.institution_id }).whereIn("subject_id", ids)
    .select("student_id", "subject_id", "term_id", "value");
  const finals = await db("school_final_grades").where({ school_class_id: cls.id, institution_id: cls.institution_id }).whereIn("subject_id", ids)
    .select("id", "student_id", "subject_id", "term_id", "value");
  const finalOf = (studentId, subjectId, termId) =>
    finals.find((f) => f.student_id === studentId && f.subject_id === subjectId && (f.term_id ?? null) === termId) || null;

  return {
    terms,
    result(studentId, subjectId) {
      const quarters = terms.map((t) => {
        const values = marks.filter((m) => m.student_id === studentId && m.subject_id === subjectId && m.term_id === t.id).map((m) => Number(m.value));
        const final = finalOf(studentId, subjectId, t.id);
        const average = avg(values);
        return {
          term_id: t.id, name: t.name, marks: values.length, average,
          final: final ? Number(final.value) : null,
          value: final ? Number(final.value) : average,
          is_final: Boolean(final),
        };
      });
      const quarterValues = quarters.map((q) => (q.is_final ? q.final : roundMark(q.average))).filter((v) => v != null);
      const annualFinal = finalOf(studentId, subjectId, null);
      const suggested = quarterValues.length ? roundMark(avg(quarterValues)) : null;
      return {
        subject_id: subjectId,
        quarters,
        annual: {
          final: annualFinal ? Number(annualFinal.value) : null,
          suggested,
          value: annualFinal ? Number(annualFinal.value) : suggested,
          is_final: Boolean(annualFinal),
        },
      };
    },
  };
}

router.get("/:classId/final-grades", async (req) => {
  const cls = await ownClass(req);
  const access = await classAccess(req, cls);
  const subjects = await visibleSubjects(cls, access);
  const subjectId = optInt(req.query.subject_id) ?? subjects[0]?.id ?? null;
  const subject = subjects.find((s) => s.id === subjectId);
  if (subjectId != null && !subject) throw forbidden("Bu fan natijalarini ko'rishga ruxsat yo'q");
  const { terms, result } = await subjectResults(cls, subjectId != null ? [subjectId] : []);
  return {
    class_id: cls.id,
    class_name: cls.name,
    max_grade: await gradeLimit(cls.institution_id),
    subjects,
    subject_id: subjectId,
    can_grade: Boolean(subject?.can_grade),
    terms: terms.map(termOut),
    students: subjectId == null ? [] : (await classStudents(cls)).map((s) => ({
      student_id: s.id, student_name: studentName(s), ...result(s.id, subjectId),
    })),
  };
});

/** Set (or clear with value null) a quarter grade (term_id) or the annual grade (term_id null). */
router.put("/:classId/final-grades", async (req) => {
  const cls = await ownClass(req);
  const access = await classAccess(req, cls);
  const b = req.body || {};
  const studentId = optInt(b.student_id);
  const subjectId = optInt(b.subject_id);
  const termId = b.term_id == null ? null : optInt(b.term_id);
  const errors = [];
  if (studentId == null) errors.push(["student_id", "Field required", "missing"]);
  if (subjectId == null) errors.push(["subject_id", "Field required", "missing"]);
  if (b.term_id != null && termId == null) errors.push(["term_id", "Input should be a valid integer", "int_type"]);
  const max = await gradeLimit(cls.institution_id);
  const value = b.value == null || b.value === "" ? null : Number(b.value);
  if (value != null && (!Number.isInteger(value) || value < 1 || value > max)) errors.push(["value", `Baho 1 dan ${max} gacha butun son bo'lishi kerak`, "value_error"]);
  if (errors.length) throw validationError(errors);

  requireGradeSubject(access, subjectId);
  if (termId != null) {
    const term = await classTerm(cls, termId);
    if (term.is_closed && !access.admin) throw badRequest(`${term.name} yopilgan: chorak bahosini faqat rahbariyat o'zgartira oladi`);
  }
  const known = new Set((await classStudents(cls)).map((s) => s.id));
  if (!known.has(studentId)) throw notFound("O'quvchi bu sinfda yo'q");

  const existing = await db("school_final_grades")
    .where({ school_class_id: cls.id, student_id: studentId, subject_id: subjectId })
    .where((q) => (termId == null ? q.whereNull("term_id") : q.where("term_id", termId)))
    .first("id");
  if (value == null) {
    if (existing) await remove("school_final_grades", { id: existing.id });
    return { message: "Baho olib tashlandi" };
  }
  if (existing) await update("school_final_grades", { id: existing.id }, { value, recorded_by_id: req.user.id });
  else {
    await insert("school_final_grades", {
      institution_id: cls.institution_id, school_class_id: cls.id, student_id: studentId,
      subject_id: subjectId, term_id: termId, value, recorded_by_id: req.user.id,
    });
  }
  return { message: termId == null ? "Yillik baho saqlandi" : "Chorak bahosi saqlandi" };
});

// ───────────────────────── class report (sinf rahbari) ─────────────────────────

async function gradeSummary(cls) {
  const subjects = await classSubjects(cls);
  const { terms, result } = await subjectResults(cls, subjects.map((s) => s.id));
  return {
    terms: terms.map(termOut),
    subjects,
    students: (await classStudents(cls)).map((s) => {
      const bySubject = subjects.map((sub) => ({ subject_name: sub.name, ...result(s.id, sub.id) }));
      return {
        student_id: s.id,
        student_name: studentName(s),
        subjects: bySubject,
        annual: avg(bySubject.map((x) => x.annual.value).filter((v) => v != null)),
      };
    }),
  };
}

router.get("/:classId/grades/summary", async (req) => {
  const cls = await ownClass(req);
  requireHomeroom(await classAccess(req, cls));
  return gradeSummary(cls);
});

router.get("/:classId/summary", async (req) => {
  const cls = await ownClass(req);
  requireHomeroom(await classAccess(req, cls));
  const [attendance, grades] = await Promise.all([attendanceSummary(cls, req.query), gradeSummary(cls)]);
  return { class_id: cls.id, class_name: cls.name, attendance, grades };
});

export default router;
