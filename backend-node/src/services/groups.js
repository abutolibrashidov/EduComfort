import { db, hydrateAll } from "../db/index.js";

const GROUP_READ_FIELDS = [
  "id", "name", "subject_id", "teacher_id", "branch_id", "level", "status", "max_students",
  "current_students", "days_of_week", "start_time", "end_time", "start_date", "end_date",
  "is_active", "created_at", "academic_year_id", "monthly_fee",
];

const byId = (rows) => new Map(rows.map((r) => [r.id, r]));

/** GroupRead with subject/teacher/branch minis, for many groups at once. */
export async function groupReadMany(groups) {
  if (!groups.length) return [];
  const ids = (k) => [...new Set(groups.map((g) => g[k]).filter(Boolean))];
  const subjects = byId(ids("subject_id").length ? await db("subjects").whereIn("id", ids("subject_id")).select("id", "name") : []);
  const teachers = byId(ids("teacher_id").length ? await db("users").whereIn("id", ids("teacher_id")).select("id", "first_name", "last_name") : []);
  const branches = byId(ids("branch_id").length ? await db("branches").whereIn("id", ids("branch_id")).select("id", "name") : []);
  return groups.map((g) => {
    const out = {};
    for (const f of GROUP_READ_FIELDS) out[f] = g[f] ?? null;
    out.current_students = g.current_students ?? 0;
    out.max_students = g.max_students ?? 30;
    out.is_active = Boolean(g.is_active ?? true);
    out.subject = subjects.get(g.subject_id) || null;
    out.teacher = teachers.get(g.teacher_id) || null;
    out.branch = branches.get(g.branch_id) || null;
    return out;
  });
}

export async function groupRead(group) {
  return (await groupReadMany([group]))[0];
}

export async function groupStudentIds(groupId) {
  return (await db("group_students").where("group_id", groupId).select("student_id")).map((r) => r.student_id);
}

/** Public fields of a user, as listed in group rosters. */
export const PUBLIC_USER_FIELDS = [
  "id", "first_name", "last_name", "phone_number", "email", "role", "is_active", "avatar",
  "branch_id", "institution_id", "parent_phone_number", "parent_name", "xp", "level",
  "streak_days", "access_code", "created_at",
];

export async function groupStudents(groupId) {
  const rows = await db("users as u")
    .join("group_students as gs", "gs.student_id", "u.id")
    .where("gs.group_id", groupId)
    .orderBy("u.first_name")
    .select(PUBLIC_USER_FIELDS.map((f) => `u.${f}`));
  return hydrateAll("users", rows);
}
