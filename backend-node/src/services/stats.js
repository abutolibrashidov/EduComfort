/** Port of app/academic/services/stats_service.py — integer percentages 0-100. */
import { db, enumValue } from "../db/index.js";

const pct = (part, total) => (total ? Math.trunc((part / total) * 100) : 0);

export async function paymentCollectionRate({ institutionId, studentId } = {}) {
  let q = db("payments as p");
  if (institutionId) q = q.join("users as u", "u.id", "p.student_id").where("u.institution_id", institutionId);
  if (studentId) q = q.where("p.student_id", studentId);
  const row = await q
    .select(db.raw("sum(case when p.status = 'completed' then p.amount else 0 end) as done"), db.raw("sum(p.amount) as total"))
    .first();
  return pct(Number(row?.done || 0), Number(row?.total || 0));
}

export async function attendanceRate({ institutionId, studentId, teacherId } = {}) {
  try {
    let q = db("attendance as a");
    if (institutionId) q = q.join("users as u", "u.id", "a.student_id").where("u.institution_id", institutionId);
    if (studentId) q = q.where("a.student_id", studentId);
    if (teacherId) q = q.join("groups as g", "g.id", "a.group_id").where("g.teacher_id", teacherId);
    const present = [enumValue("attendance", "status", "present"), enumValue("attendance", "status", "late")];
    const row = await q
      .select(
        db.raw("count(a.id) as total"),
        db.raw(`sum(case when a.status in (?, ?) then 1 else 0 end) as present`, present)
      )
      .first();
    return pct(Number(row?.present || 0), Number(row?.total || 0));
  } catch {
    return 0;
  }
}

export async function courseCompletionRate({ institutionId, studentId } = {}) {
  try {
    let q = db("groups as g");
    if (institutionId) q = q.where("g.institution_id", institutionId);
    if (studentId) q = q.join("group_students as gs", "gs.group_id", "g.id").where("gs.student_id", studentId);
    const cancelled = enumValue("groups", "status", "cancelled");
    const completed = enumValue("groups", "status", "completed");
    const row = await q
      .select(
        db.raw("sum(case when g.status <> ? then 1 else 0 end) as total", [cancelled]),
        db.raw("sum(case when g.status = ? then 1 else 0 end) as done", [completed])
      )
      .first();
    return pct(Number(row?.done || 0), Number(row?.total || 0));
  } catch {
    return 0;
  }
}

/** Sum of completed student payments of an institution, optionally within [from, to). */
export async function revenue(institutionId, from, to) {
  let q = db("payments as p").join("users as u", "u.id", "p.student_id").where("p.status", "completed");
  if (institutionId) q = q.where("u.institution_id", institutionId);
  // payment_date is a DATE column: compare as YYYY-MM-DD strings
  if (from) q = q.where("p.payment_date", ">=", from.toISOString().slice(0, 10));
  if (to) q = q.where("p.payment_date", "<", to.toISOString().slice(0, 10));
  const row = await q.sum({ s: "p.amount" }).first();
  return Number(row?.s || 0);
}

/** Revenue overview shared by the admin and staff dashboards. */
export async function revenueSummary(institutionId) {
  const now = new Date();
  const [curStart, curEnd] = monthRange(now, 0);
  const [lastStart, lastEnd] = monthRange(now, -1);
  const total = await revenue(institutionId);
  const current = await revenue(institutionId, curStart, curEnd);
  const last = await revenue(institutionId, lastStart, lastEnd);
  let growth = 0;
  if (last > 0) growth = ((current - last) / last) * 100;
  else if (current > 0) growth = 100;

  const monthly = [];
  for (let i = 5; i >= 0; i--) {
    const [s, e] = monthRange(now, -i);
    monthly.push({ month: MONTH_NAMES[s.getUTCMonth()], year: s.getUTCFullYear(), revenue: await revenue(institutionId, s, e) });
  }
  return {
    total_revenue: total,
    current_month_revenue: current,
    last_month_revenue: last,
    revenue_growth: Math.round(growth * 10) / 10,
    monthly_stats: monthly,
  };
}

/** [start, end) of the calendar month `offset` months from `date` (UTC). */
export function monthRange(date = new Date(), offset = 0) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  return [start, end];
}

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
