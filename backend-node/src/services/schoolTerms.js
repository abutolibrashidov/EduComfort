import { db, findById, hydrateAll, insert, insertMany } from "../db/index.js";
import { localDate } from "../lib/time.js";
import { currentAcademicYear } from "./school.js";

const dayMs = 24 * 60 * 60 * 1000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);

export function addDays(date, days) {
  return iso(new Date(`${String(date).slice(0, 10)}T00:00:00Z`).getTime() + days * dayMs);
}

export function daysBetween(from, to) {
  const a = new Date(`${String(from).slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${String(to).slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((b - a) / dayMs) + 1;
}

export function splitIntoTerms(startDate, endDate) {
  const total = Math.max(daysBetween(startDate, endDate), 4);
  const step = Math.floor(total / 4);
  return Array.from({ length: 4 }, (_, i) => ({
    name: `${i + 1}-chorak`,
    sequence: i + 1,
    start_date: i === 0 ? String(startDate).slice(0, 10) : addDays(startDate, i * step),
    end_date: i === 3 ? String(endDate).slice(0, 10) : addDays(startDate, (i + 1) * step - 1),
  }));
}

export async function activeAcademicYear(institutionId) {
  const years = hydrateAll(
    "academic_years",
    await db("academic_years").where("institution_id", institutionId).orderBy("start_date", "desc")
  );
  const today = localDate();
  const day = (v) => String(v ?? "").slice(0, 10);
  return years.find((y) => y.is_active) || years.find((y) => day(y.start_date) <= today && today <= day(y.end_date)) || years[0] || null;
}

export async function ensureTermsForYear(institutionId, academicYearId) {
  const year = await findById("academic_years", academicYearId);
  if (!year || year.institution_id !== Number(institutionId)) return [];
  const existing = hydrateAll("terms", await db("terms").where({ institution_id: institutionId, academic_year_id: year.id }).orderBy("sequence"));
  if (existing.length) return existing;
  await insertMany(
    "terms",
    splitIntoTerms(year.start_date, year.end_date).map((t) => ({ ...t, institution_id: institutionId, academic_year_id: year.id, is_active: t.sequence === 1 })),
  );
  return hydrateAll("terms", await db("terms").where({ institution_id: institutionId, academic_year_id: year.id }).orderBy("sequence"));
}

export async function ensureActiveTerms(institutionId) {
  if (!institutionId) return [];
  const year = (await activeAcademicYear(institutionId)) || (await currentAcademicYear(institutionId));
  return ensureTermsForYear(institutionId, year.id);
}

export async function termInInstitution(termId, institutionId) {
  const term = await findById("terms", termId);
  if (!term || (institutionId != null && term.institution_id !== Number(institutionId))) return null;
  return term;
}

/** Rounded mark from an average: 4.5 → 5, 4.49 → 4 (how a school turns a quarter average into a quarter grade). */
export const roundMark = (avg) => (avg == null ? null : Math.round(avg));

/**
 * Close a quarter: every student/subject that has daily marks in it but no quarter grade yet
 * gets the rounded average as the quarter grade. Grades already set by teachers are kept.
 */
export async function finalizeTerm(term, closedById) {
  const rows = await db("school_grades")
    .where({ institution_id: term.institution_id, term_id: term.id })
    .groupBy("school_class_id", "student_id", "subject_id")
    .select("school_class_id", "student_id", "subject_id")
    .avg({ avg: "value" });
  const existing = await db("school_final_grades")
    .where({ institution_id: term.institution_id, term_id: term.id })
    .select("school_class_id", "student_id", "subject_id");
  const have = new Set(existing.map((r) => `${r.school_class_id}|${r.student_id}|${r.subject_id}`));
  const missing = rows
    .filter((r) => !have.has(`${r.school_class_id}|${r.student_id}|${r.subject_id}`))
    .map((r) => ({
      institution_id: term.institution_id, school_class_id: r.school_class_id, student_id: r.student_id,
      subject_id: r.subject_id, term_id: term.id, value: roundMark(Number(r.avg)), recorded_by_id: closedById ?? null,
    }));
  if (missing.length) await insertMany("school_final_grades", missing);
  return missing.length;
}
