import { db, findById, hydrateAll, enumValue, where } from "../db/index.js";
import { forbidden, notFound } from "../lib/errors.js";
import { optInt } from "../lib/params.js";
import { canViewUser } from "../lib/permissions.js";
import { attendanceRate, courseCompletionRate } from "./stats.js";
import { hhmm, localDate, localTime, weekdayOf } from "../lib/time.js";
import { studentClass, timetableSlots } from "./school.js";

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

/**
 * A lesson as the student dashboard lists it. Planned lessons (a teacher's topic for a date) take the
 * group's usual start and end time, so they show "16:25" like the regular timetable, not "—".
 */
function lessonEntry({ id, title, description = null, date, group, teacherName }) {
  const start = hhmm(group?.start_time);
  return {
    id,
    title,
    description,
    lesson_date: start ? `${date}T${start}:00` : date,
    start_time: start,
    end_time: hhmm(group?.end_time),
    group_name: group?.name || "",
    teacher_name: teacherName || (group?.teacher_name && group.teacher_name !== "N/A" ? group.teacher_name : ""),
    in_progress: false,
  };
}

/**
 * The student's lessons from now on, in Uzbekistan time: planned lessons plus each group's weekly
 * timetable (days_of_week + start_time) for the coming week; a planned lesson replaces the group's regular
 * slot that day. A lesson under way right now stays in the list with in_progress: true; finished ones drop out.
 */
export function upcomingLessons(groups, planned, now = new Date(), days = 7) {
  const today = localDate(now);
  const nowTime = localTime(now);
  const byId = new Map(groups.map((g) => [g.id, g]));
  const out = planned.map((l) => lessonEntry({
    id: l.id,
    title: l.title,
    description: l.description ?? null,
    date: String(l.lesson_date).slice(0, 10),
    group: byId.get(l.group_id),
    teacherName: l.teacher_name,
  }));
  const plannedKeys = new Set(planned.map((l) => `${l.group_id}:${String(l.lesson_date).slice(0, 10)}`));
  for (let i = 0; i < days; i++) {
    const date = localDate(now, i);
    const weekday = weekdayOf(date);
    for (const g of groups) {
      if (!g.days_of_week || !g.start_time || !String(g.days_of_week).split(",").map((x) => x.trim()).includes(weekday)) continue;
      if (plannedKeys.has(`${g.id}:${date}`)) continue;
      out.push(lessonEntry({ id: `g${g.id}-${date}`, title: g.subject_name && g.subject_name !== "N/A" ? g.subject_name : g.name, date, group: g }));
    }
  }
  return out
    .filter((l) => {
      const date = l.lesson_date.slice(0, 10);
      if (date !== today) return date > today;
      if (!l.start_time || l.start_time > nowTime) return true;
      // Started: keep it only while it is still on (no end time = treat as over once begun)
      l.in_progress = Boolean(l.end_time) && nowTime < l.end_time;
      return l.in_progress;
    })
    .sort((a, b) => a.lesson_date.localeCompare(b.lesson_date));
}

export async function studentDashboard(studentId) {
  const groupIds = await activeGroupIds(studentId);
  const groups = await groupInfos(groupIds);
  // School students: their class (sinf) and its weekly timetable (dars jadvali)
  const schoolClass = await studentClass(studentId);
  const slots = schoolClass ? await timetableSlots(schoolClass.institution_id, { classIds: [schoolClass.id] }) : [];
  const teacherIds = [...new Set(groups.map((g) => g.teacher_id).filter(Boolean))];
  const sum = async (status) => Number((await db("payments").where({ student_id: studentId, status }).sum({ s: "amount" }).first())?.s || 0);
  // Today in Uzbekistan (the server clock is UTC, which is still "yesterday" before 05:00)
  const today = localDate();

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
        .limit(10)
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
    school_class: schoolClass ? { ...schoolClass, institution_id: undefined } : null,
    recent_payments: await studentPayments(studentId, 5),
    upcoming_lessons: upcomingLessons(
      [...groups, ...slots],
      hydrateAll("lessons", lessons).map((l) => ({ ...l, teacher_name: l.t_first != null ? `${l.t_first} ${l.t_last || ""}`.trim() : "" }))
    ).slice(0, 5),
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
