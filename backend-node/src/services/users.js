import { db, findById, hydrateAll } from "../db/index.js";
import { logger } from "../lib/logger.js";
import { createAccessToken, randomChoice } from "../lib/security.js";
import { issueRefreshToken } from "./authSessions.js";
import { assertSignInAllowed } from "./platformSettings.js";

/** "90 123 45 67", "901234567", "998901234567", "+998 (90) 123-45-67" -> "+998901234567". */
export function normalizePhone(value) {
  if (value == null) return value;
  const raw = String(value).trim();
  if (!/^[\d\s()+-]+$/.test(raw)) return raw;
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 9) digits = "998" + digits;
  return digits ? "+" + digits : raw;
}

/** Match a user by email (case-insensitive) or phone in any common Uzbek format. */
export function whereLogin(q, loginVal) {
  const value = String(loginVal).trim();
  return q.where((b) => {
    b.whereRaw("lower(email) = ?", [value.toLowerCase()]).orWhere("phone_number", value);
    if (/^[\d\s()+-]+$/.test(value)) {
      let digits = value.replace(/\D/g, "");
      if (digits.length === 9) digits = "998" + digits;
      if (digits) b.orWhere("phone_number", "+" + digits).orWhere("phone_number", digits);
    }
  });
}

export async function institutionOf(user) {
  return user?.institution_id ? findById("institutions", user.institution_id) : null;
}

/** The user block /auth/login returns (and that the frontend stores as sp_user). */
export async function userProfile(user, institution) {
  const inst = institution !== undefined ? institution : await institutionOf(user);
  const branch = user.branch_id ? await findById("branches", user.branch_id) : null;
  return {
    id: user.id,
    email: user.email,
    phone_number: user.phone_number,
    first_name: user.first_name,
    last_name: user.last_name,
    role: user.role,
    branch_id: user.branch_id,
    branch_name: branch ? branch.name : null,
    institution_id: user.institution_id,
    institution_name: inst ? inst.name : null,
    institution_logo: inst ? inst.logo_url : null,
    institution_type: inst ? inst.institution_type : "CENTER",
    is_super_admin: Boolean(user.is_super_admin),
    is_active: Boolean(user.is_active),
  };
}

/** Same token + user payload as /auth/login. */
/** Token + user payload of /auth/login. With `req` it also starts a refresh-token session. */
export async function tokenResponse(user, req = null) {
  await assertSignInAllowed(user);
  const profile = await userProfile(user);
  const access_token = createAccessToken({
    ...profile,
    sub: String(user.id),
    user_id: user.id,
    is_platform_admin: Boolean(user.is_platform_admin),
  });
  const result = { access_token, token_type: "bearer", user: profile };
  if (req) result.refresh_token = await issueRefreshToken(user, req);
  return result;
}

/** Unique 6-character token parents use to link to a student. */
export async function generateStudentToken(trx = db) {
  for (;;) {
    const token = randomChoice("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", 6);
    if (!(await trx("users").where("student_token", token).first("id"))) return token;
  }
}

/**
 * Placeholder phone for a soft-deleted account. It frees the real number for reuse,
 * stays unique (it carries the id) and fits the VARCHAR(20) column.
 */
export const deletedPhone = (userId, phone) => `del${userId}:${String(phone || "").replace(/\D/g, "")}`.slice(0, 20);

export function splitFullName(fullNameValue) {
  const value = String(fullNameValue || "").trim();
  const i = value.indexOf(" ");
  return i === -1 ? [value, ""] : [value.slice(0, i), value.slice(i + 1)];
}

const USER_READ_FIELDS = [
  "id", "first_name", "last_name", "phone_number", "email", "parent_phone_number", "parent_name",
  "parent_telegram_chat_id", "role", "is_active", "is_super_admin", "branch_id", "branch",
  "created_at", "updated_at", "access_code", "student_groups",
];

/** UserRead for many users at once (branches and groups loaded in two queries). */
/** GroupMini with the subject and teacher a student is linked to through the group. */
function groupMini(g) {
  return {
    id: g.id, name: g.name, subject_id: g.subject_id, level: g.level, status: g.status,
    current_students: g.current_students ?? 0,
    subject: g.subject_id ? { id: g.subject_id, name: g.subject_name } : null,
    teacher: g.teacher_id ? { id: g.teacher_id, first_name: g.teacher_first_name ?? null, last_name: g.teacher_last_name ?? null } : null,
  };
}

export async function userReadMany(users) {
  if (!users.length) return [];
  const branchIds = [...new Set(users.map((u) => u.branch_id).filter(Boolean))];
  const branches = branchIds.length ? await db("branches").whereIn("id", branchIds).select("id", "name") : [];
  const branchById = new Map(branches.map((b) => [b.id, b]));

  const groupsByStudent = new Map();
  const ids = users.map((u) => u.id);
  for (let i = 0; i < ids.length; i += 500) {
    const rows = await db("group_students as gs")
      .join("groups as g", "g.id", "gs.group_id")
      .whereIn("gs.student_id", ids.slice(i, i + 500))
      .leftJoin("subjects as s", "s.id", "g.subject_id")
      .leftJoin("users as t", "t.id", "g.teacher_id")
      .select("gs.student_id", "g.id", "g.name", "g.subject_id", "g.level", "g.status", "g.current_students",
        "g.teacher_id", "s.name as subject_name", "t.first_name as teacher_first_name", "t.last_name as teacher_last_name");
    for (const g of hydrateAll("groups", rows)) {
      const list = groupsByStudent.get(g.student_id) || [];
      list.push(groupMini(g));
      groupsByStudent.set(g.student_id, list);
    }
  }

  // School students: their class (sinf)
  const classByStudent = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    const rows = await db("enrollments as e")
      .join("school_classes as c", "c.id", "e.school_class_id")
      .whereIn("e.student_id", ids.slice(i, i + 500))
      .orderBy("e.id")
      .select("e.student_id", "c.id", "c.name");
    for (const r of rows) classByStudent.set(r.student_id, { id: r.id, name: r.name });
  }

  // Teachers: the subjects they teach and the groups they lead
  const subjectsByTeacher = new Map();
  const groupsByTeacher = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const subjectRows = await db("teacher_subjects as ts")
      .join("subjects as s", "s.id", "ts.subject_id")
      .whereIn("ts.teacher_id", chunk)
      .orderBy("s.name")
      .select("ts.teacher_id", "s.id", "s.name");
    for (const r of subjectRows) {
      const list = subjectsByTeacher.get(r.teacher_id) || [];
      list.push({ id: r.id, name: r.name });
      subjectsByTeacher.set(r.teacher_id, list);
    }
    const groupRows = await db("groups as g")
      .leftJoin("subjects as s", "s.id", "g.subject_id")
      .whereIn("g.teacher_id", chunk)
      .orderBy("g.name")
      .select("g.id", "g.name", "g.subject_id", "g.level", "g.status", "g.current_students", "g.teacher_id", "s.name as subject_name");
    for (const g of hydrateAll("groups", groupRows)) {
      const list = groupsByTeacher.get(g.teacher_id) || [];
      list.push(groupMini(g));
      groupsByTeacher.set(g.teacher_id, list);
    }
  }

  return users.map((u) => {
    const out = {};
    for (const f of USER_READ_FIELDS) out[f] = u[f] ?? null;
    out.is_active = Boolean(u.is_active);
    out.is_super_admin = Boolean(u.is_super_admin);
    out.branch = u.branch_id ? branchById.get(u.branch_id) || null : null;
    out.student_groups = groupsByStudent.get(u.id) || [];
    out.school_class = classByStudent.get(u.id) || null;
    out.subjects = subjectsByTeacher.get(u.id) || [];
    out.teaching_groups = groupsByTeacher.get(u.id) || [];
    return out;
  });
}

export async function userRead(user) {
  return (await userReadMany([user]))[0];
}

const STUDENT_DATA = [
  "DELETE FROM student_performance WHERE student_id = :uid",
  "DELETE FROM exam_performance_detail WHERE student_id = :uid",
  "DELETE FROM workbook_performance_detail WHERE student_id = :uid OR submission_id IN (SELECT id FROM workbook_submissions WHERE student_id = :uid)",
  "DELETE FROM student_exercise_submissions WHERE student_id = :uid",
  "DELETE FROM workbook_progress WHERE student_id = :uid",
  "DELETE FROM workbook_submissions WHERE student_id = :uid",
  "DELETE FROM unit_progress WHERE student_id = :uid",
  "DELETE FROM book_progress WHERE student_id = :uid",
  "DELETE FROM student_course_progress WHERE enrollment_id IN (SELECT id FROM student_enrollments WHERE student_id = :uid)",
  "DELETE FROM student_enrollments WHERE student_id = :uid",
  "DELETE FROM student_lesson_progress WHERE student_id = :uid",
  "DELETE FROM attendance WHERE student_id = :uid",
  "DELETE FROM daily_attendance WHERE student_id = :uid",
  "DELETE FROM grades WHERE student_id = :uid",
  "DELETE FROM enrollments WHERE student_id = :uid",
  "DELETE FROM group_students WHERE student_id = :uid",
  "DELETE FROM monthly_fees WHERE student_id = :uid",
  "DELETE FROM payments WHERE student_id = :uid",
  "DELETE FROM parent_students WHERE student_id = :uid OR parent_id = :uid",
  "DELETE FROM student_books WHERE assigned_to_student_id = :uid",
];
const TEACHER_DATA = [
  "DELETE FROM exam_answers WHERE submission_id IN (SELECT id FROM exam_submissions WHERE exam_id IN (SELECT id FROM exams WHERE created_by_id = :uid))",
  "DELETE FROM exam_performance_detail WHERE exam_id IN (SELECT id FROM exams WHERE created_by_id = :uid)",
  "DELETE FROM exam_submissions WHERE exam_id IN (SELECT id FROM exams WHERE created_by_id = :uid)",
  "DELETE FROM exam_questions WHERE exam_id IN (SELECT id FROM exams WHERE created_by_id = :uid)",
  "DELETE FROM workbook_exercises WHERE workbook_id IN (SELECT id FROM interactive_workbooks WHERE created_by_id = :uid)",
  "DELETE FROM course_assignments WHERE course_id IN (SELECT id FROM online_courses WHERE instructor_id = :uid)",
  "DELETE FROM gradebook_scores WHERE exam_id IN (SELECT ge.id FROM gradebook_exams ge JOIN gradebook_levels gl ON ge.level_id = gl.id WHERE gl.created_by_id = :uid)",
  "DELETE FROM gradebook_exams WHERE level_id IN (SELECT id FROM gradebook_levels WHERE created_by_id = :uid)",
  "DELETE FROM ielts_reading_answers WHERE submission_id IN (SELECT id FROM ielts_submissions WHERE exam_id IN (SELECT id FROM ielts_exams WHERE created_by_id = :uid))",
  "DELETE FROM ielts_listening_answers WHERE submission_id IN (SELECT id FROM ielts_submissions WHERE exam_id IN (SELECT id FROM ielts_exams WHERE created_by_id = :uid))",
  "DELETE FROM ielts_submissions WHERE exam_id IN (SELECT id FROM ielts_exams WHERE created_by_id = :uid)",
  "DELETE FROM ielts_writing_tasks WHERE exam_id IN (SELECT id FROM ielts_exams WHERE created_by_id = :uid)",
  "DELETE FROM exams WHERE created_by_id = :uid",
  "DELETE FROM interactive_workbooks WHERE created_by_id = :uid",
  "DELETE FROM workbooks WHERE created_by_id = :uid",
  "DELETE FROM gradebook_levels WHERE created_by_id = :uid",
  "DELETE FROM materials WHERE teacher_id = :uid",
  "DELETE FROM lessons WHERE teacher_id = :uid",
  "UPDATE groups SET teacher_id = NULL WHERE teacher_id = :uid",
  "DELETE FROM timetables WHERE teacher_id = :uid",
  "DELETE FROM posts WHERE author_id = :uid",
  "DELETE FROM online_courses WHERE instructor_id = :uid",
  "DELETE FROM teacher_payments WHERE teacher_id = :uid OR created_by_id = :uid",
  "DELETE FROM expenses WHERE created_by_id = :uid",
  "DELETE FROM ielts_exams WHERE created_by_id = :uid",
  "DELETE FROM books WHERE uploaded_by_user_id = :uid OR reviewed_by_user_id = :uid",
];
const SHARED_DATA = [
  "DELETE FROM exam_answers WHERE submission_id IN (SELECT id FROM exam_submissions WHERE student_id = :uid)",
  "DELETE FROM exam_performance_detail WHERE submission_id IN (SELECT id FROM exam_submissions WHERE student_id = :uid)",
  "DELETE FROM exam_submissions WHERE student_id = :uid",
  "DELETE FROM ielts_reading_answers WHERE submission_id IN (SELECT id FROM ielts_submissions WHERE student_id = :uid)",
  "DELETE FROM ielts_listening_answers WHERE submission_id IN (SELECT id FROM ielts_submissions WHERE student_id = :uid)",
  "DELETE FROM ielts_submissions WHERE student_id = :uid",
  "DELETE FROM assignment_submissions WHERE student_id = :uid OR graded_by_id = :uid",
  "DELETE FROM student_answers WHERE student_id = :uid OR graded_by_user_id = :uid",
  "DELETE FROM user_achievements WHERE user_id = :uid",
  "DELETE FROM announcements WHERE author_id = :uid",
  "DELETE FROM feedbacks WHERE user_id = :uid",
  "DELETE FROM messages WHERE sender_id = :uid",
  "DELETE FROM conversation_participants WHERE user_id = :uid",
  "DELETE FROM post_likes WHERE user_id = :uid",
  "DELETE FROM comments WHERE user_id = :uid",
  "DELETE FROM user_follows WHERE follower_id = :uid OR followed_id = :uid",
  "UPDATE expenses SET recipient_id = NULL WHERE recipient_id = :uid",
  "DELETE FROM student_books WHERE assigned_by_id = :uid",
  "DELETE FROM teacher_ratings WHERE rater_id = :uid OR teacher_id = :uid",
];

/**
 * Permanently delete a user and their data. Each statement runs on its own so a
 * table or column missing in an older database never blocks the rest.
 */
export async function cascadeDeleteUser(userId) {
  const user = await db("users").where("id", userId).first("id", "role");
  if (!user) return false;
  const role = String(user.role || "").toLowerCase();
  const teacherLike = ["teacher", "school_teacher", "admin", "super_admin"].includes(role);
  const statements = [...SHARED_DATA, ...(teacherLike ? TEACHER_DATA : []), ...STUDENT_DATA];
  const groupIds = (await db("group_students").where("student_id", userId).select("group_id")).map((r) => r.group_id);

  for (const sql of statements) {
    const n = (sql.match(/:uid/g) || []).length;
    try {
      await db.raw(sql.replace(/:uid/g, "?"), Array(n).fill(userId));
    } catch (err) {
      logger.debug(`Row deletion skipped (${sql.split(" ")[2]}): ${err.message}`);
    }
  }
  await db("users").where("id", userId).del();
  // Keep the cached roster size of the groups the student left in step with group_students
  for (const gid of groupIds) {
    const c = Number((await db("group_students").where("group_id", gid).count({ c: "*" }).first())?.c || 0);
    await db("groups").where("id", gid).update({ current_students: c });
  }
  logger.info(`User ${userId} and associated data deleted`);
  return true;
}
