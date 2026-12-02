import { db, findById, hydrateAll, enumValue, where } from "../db/index.js";
import { forbidden, notFound } from "../lib/errors.js";
import { optInt } from "../lib/params.js";
import { canViewUser } from "../lib/permissions.js";
import { attendanceRate, courseCompletionRate } from "./stats.js";

/** Which student's data to show: the caller, or (for staff impersonating) ?student_id. */
export async function targetStudentId(user, studentIdParam) {
  const id = optInt(studentIdParam);
  if (!id) return user.id;
  const target = await findById("users", id);
  if (!target) throw notFound("Student not found");
  if (!canViewUser(user, target)) throw forbidden("Access denied: Cannot view this student's data");
  return target.id;
}

export async function activeGroupIds(studentId) {
  const rows = await db("group_students").where({ student_id: studentId }).where((b) => b.where(where("group_students", { is_active: true })).orWhereNull("is_active")).select("group_id");
  return rows.map((r) => r.group_id);
}

/** GroupInfo rows (name, subject, teacher, schedule) for the given group ids. */
export async function groupInfos(groupIds) {
  if (!groupIds.length) return [];
  const rows = await db("groups as g")
    .leftJoin("subjects as s", "s.id", "g.subject_id")
    .leftJoin("users as t", "t.id", "g.teacher_id")
    .whereIn("g.id", groupIds)
    .select("g.*", "s.name as subject_name", "t.first_name as t_first", "t.last_name as t_last");
  return hydrateAll("groups", rows).map((g) => ({
    id: g.id,
    name: g.name,
    subject_name: g.subject_name || "N/A",
    teacher_name: g.t_first != null ? `${g.t_first} ${g.t_last}` : "N/A",
    level: g.level || "N/A",
    days_of_week: g.days_of_week ?? null,
    start_time: g.start_time ?? null,
    end_time: g.end_time ?? null,
    start_date: g.start_date ?? null,
    end_date: g.end_date ?? null,
    current_students: g.current_students ?? 0,
    max_students: g.max_students ?? 30,
    status: g.status,
    teacher_id: g.teacher_id,
  }));
}

const paymentInfo = (p) => ({
  id: p.id,
  amount: p.amount,
  payment_method: p.payment_method,
  payment_date: String(p.payment_date),
  status: p.status,
  description: p.description ?? null,
});

export async function studentPayments(studentId, limit) {
  let q = db("payments").where("student_id", studentId).orderBy("payment_date", "desc");
  if (limit) q = q.limit(limit);
  return hydrateAll("payments", await q).map(paymentInfo);
}

/** Gradebook progress of one student across the given groups. */
export async function studentGradebooks(studentId, groupIds) {
  if (!groupIds.length) return [];
  const levels = hydrateAll(
    "gradebook_levels",
    await db("gradebook_levels as l").join("groups as g", "g.id", "l.group_id").whereIn("l.group_id", groupIds).select("l.*", "g.name as group_name")
  ).filter((l) => l.is_active !== false);
  if (!levels.length) return [];
  const exams = hydrateAll("gradebook_exams", await db("gradebook_exams").whereIn("level_id", levels.map((l) => l.id)).orderBy("id"));
  const scores = new Map(
    hydrateAll("gradebook_scores", await db("gradebook_scores").where("student_id", studentId).whereIn("exam_id", exams.map((e) => e.id).concat([0]))).map((s) => [s.exam_id, s])
  );
  return levels.map((lvl) => {
    const list = exams.filter((e) => e.level_id === lvl.id);
    let earned = 0;
    let possible = 0;
    const items = list.map((ex) => {
      const sc = scores.get(ex.id);
      if (sc) {
        earned += sc.score;
        possible += ex.max_score;
      }
      return { exam_title: ex.title, max_score: ex.max_score, score: sc ? sc.score : null, comment: sc ? sc.comment : null, date: ex.exam_date ? String(ex.exam_date).slice(0, 10) : "" };
    });
    const pct = possible > 0 ? (earned / Math.max(possible, 1)) * 100 : 0;
    return {
      level_id: lvl.id,
      level_title: lvl.title,
      group_name: lvl.group_name || "Unknown Group",
      passing_percentage: lvl.passing_percentage,
      total_exams: list.length,
      student_score_percentage: Math.round(pct * 10) / 10,
      is_passing: possible === 0 ? true : pct >= lvl.passing_percentage,
      exams: items,
    };
  });
}

export async function studentDashboard(studentId) {
  const groupIds = await activeGroupIds(studentId);
  const groups = await groupInfos(groupIds);
  const teacherIds = [...new Set(groups.map((g) => g.teacher_id).filter(Boolean))];
  const sum = async (status) => Number((await db("payments").where({ student_id: studentId, status }).sum({ s: "amount" }).first())?.s || 0);
  const today = new Date().toISOString().slice(0, 10);

  const groupChats = groupIds.length
    ? Number((await db("conversations").where("type", enumValue("conversations", "type", "group")).whereIn("group_id", groupIds).count({ c: "*" }).first())?.c || 0)
    : 0;

  const lessons = groupIds.length
    ? await db("lessons as l")
        .leftJoin("groups as g", "g.id", "l.group_id")
        .leftJoin("users as t", "t.id", "l.teacher_id")
        .whereIn("l.group_id", groupIds)
        .where("l.lesson_date", ">=", today)
        .orderBy("l.lesson_date", "asc")
        .limit(5)
        .select("l.*", "g.name as group_name", "t.first_name as t_first", "t.last_name as t_last")
    : [];

  const materials = groupIds.length || teacherIds.length
    ? hydrateAll(
        "materials",
        await db("materials as m")
          .leftJoin("groups as g", "g.id", "m.group_id")
          .where((b) => {
            if (groupIds.length) b.orWhereIn("m.group_id", groupIds);
            if (teacherIds.length) b.orWhereIn("m.teacher_id", teacherIds);
          })
          .orderBy("m.created_at", "desc")
          .limit(10)
          .select("m.*", "g.name as group_name")
      )
    : [];

  const exams = groupIds.length
    ? hydrateAll(
        "exams",
        await db("exams as e")
          .leftJoin("subjects as s", "s.id", "e.subject_id")
          .whereIn("e.group_id", groupIds)
          .where("e.status", enumValue("exams", "status", "published"))
          .where((b) => b.where("e.end_date", ">=", new Date()).orWhereNull("e.end_date"))
          .orderBy("e.start_date", "asc")
          .limit(5)
          .select("e.*", "s.name as subject_name")
      )
    : [];

  return {
    stats: {
      total_groups: groups.length,
      active_groups: groups.filter((g) => g.status === "active").length,
      total_payments: await sum("completed"),
      pending_payments: await sum("pending"),
      attendance_rate: await attendanceRate({ studentId }),
      completion_rate: await courseCompletionRate({ studentId }),
    },
    enrolled_groups: groups.map(({ status, teacher_id, ...g }) => g),
    recent_payments: await studentPayments(studentId, 5),
    upcoming_lessons: hydrateAll("lessons", lessons).map((l) => ({
      id: l.id,
      title: l.title,
      description: l.description ?? null,
      lesson_date: String(l.lesson_date),
      group_name: l.group_name || "",
      teacher_name: l.t_first != null ? `${l.t_first} ${l.t_last}` : "",
    })),
    recent_materials: materials.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description ?? null,
      file_path: m.file_path,
      file_name: m.file_name,
      file_type: m.file_type,
      created_at: m.created_at,
      group_name: m.group_name || "Global",
    })),
    upcoming_exams: exams.map((e) => ({
      id: e.id,
      title: e.title,
      subject_name: e.subject_name || "",
      total_points: e.total_points,
      duration_minutes: e.duration_minutes ?? null,
      start_date: e.start_date ?? null,
      end_date: e.end_date ?? null,
    })),
    gradebooks: await studentGradebooks(studentId, groupIds),
    group_chats_available: groupChats,
  };
}
