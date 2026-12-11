/**
 * Private schools: what a new class (sinf) needs, putting students into a class,
 * and the weekly timetable (dars jadvali) as lesson slots for the teacher and student dashboards.
 */
import { db, findById, findOne, hydrateAll, insert, update } from "../db/index.js";
import { localDate } from "../lib/time.js";
import { createStudentInvoice } from "./invoicing.js";

export async function isSchool(institutionId) {
  if (!institutionId) return false;
  const inst = await findById("institutions", institutionId);
  return String(inst?.institution_type || "").toUpperCase() === "SCHOOL";
}

/**
 * The academic year a new class belongs to: the active one, else the one covering today, else the latest.
 * A school that has none yet gets the current school year (September to June) so "Sinf yaratish" works
 * on day one; the admin can rename or change it on the O'quv yillari page.
 */
export async function currentAcademicYear(institutionId) {
  const years = hydrateAll("academic_years", await db("academic_years").where("institution_id", institutionId).orderBy("start_date", "desc"));
  const today = localDate();
  const day = (v) => String(v ?? "").slice(0, 10);
  const found = years.find((y) => y.is_active) || years.find((y) => day(y.start_date) <= today && today <= day(y.end_date)) || years[0];
  if (found) return found;
  const [year, month] = today.split("-").map(Number);
  const start = month >= 8 ? year : year - 1;
  return insert("academic_years", {
    institution_id: institutionId,
    name: `${start}-${start + 1}`,
    start_date: `${start}-09-01`,
    end_date: `${start + 1}-06-30`,
    is_active: true,
  });
}

/** "5-A", "5A", "10 «B»" → 5 / 10; a name without a grade number → null. */
export function gradeNumber(name) {
  const n = Number(/^\s*(\d{1,2})(?!\d)/.exec(String(name ?? ""))?.[1]);
  return n >= 1 && n <= 12 ? n : null;
}

/** The grade level (1-sinf … 11-sinf) a class name points to, created when the school has not added it yet. */
export async function gradeLevelFor(institutionId, className) {
  const n = gradeNumber(className);
  const levels = hydrateAll("grade_levels", await db("grade_levels").where("institution_id", institutionId));
  if (n != null) {
    const found = levels.find((l) => Number(l.sequence) === n) || levels.find((l) => gradeNumber(l.name) === n);
    return found || insert("grade_levels", { institution_id: institutionId, name: `${n}-sinf`, sequence: n, monthly_fee: null });
  }
  return levels.find((l) => Number(l.sequence) === 0) || insert("grade_levels", { institution_id: institutionId, name: "Boshqa", sequence: 0, monthly_fee: null });
}

export const classSize = async (classId) =>
  Number((await db("enrollments").where("school_class_id", classId).count({ c: "*" }).first())?.c || 0);

/**
 * Put a student in a class (one enrollment per academic year) and open this month's fee when the
 * grade level, or the school's default, has a price.
 */
export async function enrollInClass(cls, studentId) {
  const enrollment = await findOne("enrollments", { student_id: studentId, academic_year_id: cls.academic_year_id, institution_id: cls.institution_id });
  if (!enrollment) {
    await insert("enrollments", {
      student_id: studentId, academic_year_id: cls.academic_year_id, grade_level_id: cls.grade_level_id,
      institution_id: cls.institution_id, school_class_id: cls.id, status: "active",
    });
  } else {
    await update("enrollments", { id: enrollment.id }, { school_class_id: cls.id, grade_level_id: cls.grade_level_id });
  }
  const grade = cls.grade_level_id ? await findById("grade_levels", cls.grade_level_id) : null;
  const inst = await findById("institutions", cls.institution_id);
  if (Number(grade?.monthly_fee || 0) > 0 || Number(inst?.default_monthly_fee || 0) > 0) {
    await createStudentInvoice(studentId, cls.institution_id, { gradeLevelId: cls.grade_level_id });
  }
}

// Stored timetable weekday (enum name or its Uzbek label) → the "Mon".."Sun" used by group schedules
const DAY_ABBR = {
  MONDAY: "Mon", TUESDAY: "Tue", WEDNESDAY: "Wed", THURSDAY: "Thu", FRIDAY: "Fri", SATURDAY: "Sat", SUNDAY: "Sun",
  Dushanba: "Mon", Seshanba: "Tue", Chorshanba: "Wed", Payshanba: "Thu", Juma: "Fri", Shanba: "Sat", Yakshanba: "Sun",
};

/**
 * Timetable rows as weekly lesson slots shaped like groups (name, subject_name, days_of_week, start_time,
 * end_time), so the dashboards' lesson calendars treat a school lesson like a group lesson.
 */
export async function timetableSlots(institutionId, { teacherId = null, classIds = null } = {}) {
  if (!institutionId || (classIds && !classIds.length)) return [];
  let q = db("timetables as t")
    .leftJoin("school_classes as c", "c.id", "t.school_class_id")
    .leftJoin("subjects as s", "s.id", "t.subject_id")
    .leftJoin("users as u", "u.id", "t.teacher_id")
    .where("t.institution_id", institutionId);
  if (teacherId) q = q.where("t.teacher_id", teacherId);
  if (classIds) q = q.whereIn("t.school_class_id", classIds);
  const rows = hydrateAll("timetables", await q.select("t.*", "c.name as class_name", "s.name as subject_name", "u.first_name as t_first", "u.last_name as t_last"));
  return rows
    .map((r) => ({
      id: `tt${r.id}`,
      name: r.class_name || "",
      subject_name: r.subject_name || "",
      teacher_name: r.t_first != null ? `${r.t_first} ${r.t_last || ""}`.trim() : "",
      days_of_week: DAY_ABBR[r.day_of_week] || null,
      start_time: r.start_time ?? null,
      end_time: r.end_time ?? null,
      room_number: r.room_number ?? null,
      school_class_id: r.school_class_id,
      status: "active",
    }))
    .filter((s) => s.days_of_week && s.start_time);
}

/** The class a student is in now (latest enrollment that has one), with the homeroom teacher. */
export async function studentClass(studentId) {
  const row = await db("enrollments as e")
    .join("school_classes as c", "c.id", "e.school_class_id")
    .leftJoin("users as t", "t.id", "c.homeroom_teacher_id")
    .where("e.student_id", studentId)
    .orderBy("e.id", "desc")
    .first("c.id", "c.name", "c.max_students", "c.institution_id", "t.first_name as t_first", "t.last_name as t_last");
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    institution_id: row.institution_id,
    teacher_name: row.t_first != null ? `${row.t_first} ${row.t_last || ""}`.trim() : "",
    current_students: await classSize(row.id),
    max_students: row.max_students ?? 30,
  };
}

/** Classes a teacher leads (homeroom) or teaches in the timetable, with their students' ids. */
export async function teacherClasses(institutionId, teacherId) {
  if (!institutionId) return { classIds: [], studentIds: [] };
  const homeroom = await db("school_classes").where({ institution_id: institutionId, homeroom_teacher_id: teacherId }).pluck("id");
  const taught = await db("timetables").where({ institution_id: institutionId, teacher_id: teacherId }).distinct().pluck("school_class_id");
  const classIds = [...new Set([...homeroom, ...taught].filter(Boolean))];
  const studentIds = classIds.length ? await db("enrollments").whereIn("school_class_id", classIds).distinct().pluck("student_id") : [];
  return { classIds, studentIds };
}
