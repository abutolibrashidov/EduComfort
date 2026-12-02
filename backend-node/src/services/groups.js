import { db, findById, findOne, hydrateAll, insert, remove, update } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { isAdminOrHigher, isPlatformOwner } from "../lib/permissions.js";
import { createStudentInvoice } from "./invoicing.js";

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

// ───────────────────────── enrollment ─────────────────────────

/** A group the user may add students to / remove students from. */
export async function managedGroupById(user, groupId) {
  if (!isAdminOrHigher(user) && !isPlatformOwner(user)) throw forbidden("Not enough permissions");
  const group = await findById("groups", groupId);
  if (!group) throw notFound("Group not found");
  if (!isPlatformOwner(user) && group.institution_id !== user.institution_id) {
    throw forbidden("Group belongs to a different institution");
  }
  return group;
}

export async function refreshStudentCount(groupId) {
  const c = Number((await db("group_students").where("group_id", groupId).count({ c: "*" }).first())?.c || 0);
  await update("groups", { id: groupId }, { current_students: c });
  return c;
}

/** Add a student; their monthly payment day is the enrollment day, and this month's fee is created. */
export async function addStudentToGroup(user, group, studentId) {
  const student = await findById("users", studentId);
  if (!student) throw notFound("Student not found");
  if (!isPlatformOwner(user) && student.institution_id !== group.institution_id) {
    throw forbidden("Student belongs to a different institution");
  }
  if (await findOne("group_students", { group_id: group.id, student_id: studentId })) throw badRequest("Student already in this group");
  const current = Number((await db("group_students").where("group_id", group.id).count({ c: "*" }).first())?.c || 0);
  if (current >= (group.max_students ?? 30)) throw badRequest("Group is full");

  const now = new Date();
  const paymentDay = Math.min(now.getUTCDate(), 28); // clamp for February
  const enrollment = await insert("group_students", { group_id: group.id, student_id: studentId, is_active: true, payment_day: paymentDay });
  await refreshStudentCount(group.id);

  const inst = await findById("institutions", group.institution_id);
  const fee = Number(enrollment.custom_monthly_fee || group.monthly_fee || inst?.default_monthly_fee || 0);
  const month = now.getUTCMonth() + 1;
  const year = now.getUTCFullYear();
  const dueDate = `${year}-${String(month).padStart(2, "0")}-${String(paymentDay).padStart(2, "0")}`;

  const existingFee = await findOne("monthly_fees", { student_id: studentId, group_id: group.id, month, year });
  if (!existingFee) {
    await insert("monthly_fees", {
      student_id: studentId, institution_id: group.institution_id, group_id: group.id,
      amount: fee, month, year, due_date: dueDate, status: "pending",
    });
  } else if (inst?.institution_type === "CENTER") {
    await createStudentInvoice(studentId, group.institution_id, { groupId: group.id });
  }
  return {
    message: "Student added successfully",
    payment_day: paymentDay,
    monthly_fee_created: !existingFee,
    due_date: dueDate,
  };
}

export async function removeStudentFromGroup(group, studentId) {
  if (!(await findById("users", studentId))) throw notFound("Student not found");
  const removed = await remove("group_students", { group_id: group.id, student_id: studentId });
  if (!removed) throw badRequest("Student is not in this group");
  await refreshStudentCount(group.id);
  return { message: "Student removed successfully" };
}

/** Enroll / unenroll a student so their groups are exactly `groupIds` (each change validated like the group endpoints). */
export async function syncStudentGroups(user, studentId, groupIds) {
  const wanted = new Set(groupIds);
  const current = new Set((await db("group_students").where("student_id", studentId).select("group_id")).map((r) => r.group_id));
  for (const gid of current) {
    if (!wanted.has(gid)) await removeStudentFromGroup(await managedGroupById(user, gid), studentId);
  }
  for (const gid of wanted) {
    if (!current.has(gid)) await addStudentToGroup(user, await managedGroupById(user, gid), studentId);
  }
}

/** Replace the subjects a teacher teaches; only subjects of the teacher's institution are allowed. */
export async function setTeacherSubjects(teacher, subjectIds) {
  const ids = [...new Set(subjectIds)];
  const subjects = ids.length ? await db("subjects").whereIn("id", ids).select("id", "institution_id") : [];
  if (subjects.length !== ids.length || subjects.some((s) => s.institution_id != null && s.institution_id !== teacher.institution_id)) {
    throw badRequest("Subject not found in this institution");
  }
  await db.transaction(async (trx) => {
    await trx("teacher_subjects").where("teacher_id", teacher.id).del();
    if (ids.length) await trx("teacher_subjects").insert(ids.map((sid) => ({ teacher_id: teacher.id, subject_id: sid })));
  });
}
