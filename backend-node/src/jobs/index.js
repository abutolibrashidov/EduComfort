/**
 * Periodic jobs (replaces Celery Beat). A one-minute tick checks the schedule in
 * Tashkent time; each run is claimed in the KV store first, so with Redis only
 * one server instance runs it.
 */
import { db, findById, hydrateAll, insert, update, where, enumValue } from "../db/index.js";
import { kv } from "../lib/kv.js";
import { logger } from "../lib/logger.js";
import { localDate } from "../lib/time.js";
import {
  sendPaymentReminder,
  sendBlockedNotification,
  sendParentBlockedNotification,
  uzDate,
} from "../services/sms.js";
import { sendDueReminder } from "../services/parentNotify.js";

const TASHKENT_OFFSET_MS = 5 * 3600_000; // UTC+5, no daylight saving
const tashkentNow = () => new Date(Date.now() + TASHKENT_OFFSET_MS);
const ymd = (d) => d.toISOString().slice(0, 10);

// ───────────────────────── institution subscriptions ─────────────────────────

/** SMS a day before the subscription is due (once per day). */
export async function remindUpcomingSubscriptions() {
  const now = tashkentNow();
  const tomorrow = ymd(new Date(now.getTime() + 86_400_000));
  const subs = hydrateAll(
    "institution_subscriptions",
    await db("institution_subscriptions").where("status", enumValue("institution_subscriptions", "status", "active")).whereNotNull("next_billing_date")
  );
  let sent = 0;
  for (const sub of subs) {
    if (ymd(new Date(new Date(sub.next_billing_date).getTime() + TASHKENT_OFFSET_MS)) !== tomorrow) continue;
    if (sub.last_notified_at && ymd(new Date(new Date(sub.last_notified_at).getTime() + TASHKENT_OFFSET_MS)) === ymd(now)) continue;
    if (!sub.contact_phone) continue;
    const inst = await findById("institutions", sub.institution_id);
    const ok = await sendPaymentReminder(sub.contact_phone, inst?.name || `Muassasa #${sub.institution_id}`, sub.monthly_price || 0, uzDate(new Date(new Date(sub.next_billing_date).getTime() + TASHKENT_OFFSET_MS)));
    if (ok) {
      await update("institution_subscriptions", { id: sub.id }, { last_notified_at: new Date() });
      sent += 1;
    }
  }
  if (sent) logger.info(`Billing: ${sent} subscription reminder(s) sent`);
}

/** Block institutions whose due date passed without a payment. */
export async function blockOverdueSubscriptions() {
  const now = new Date();
  const subs = hydrateAll(
    "institution_subscriptions",
    await db("institution_subscriptions").where("status", enumValue("institution_subscriptions", "status", "active")).whereNotNull("next_billing_date").where("next_billing_date", "<", now)
  );
  let blocked = 0;
  for (const sub of subs) {
    if (sub.payment_received_at && new Date(sub.payment_received_at) >= new Date(sub.next_billing_date)) continue;
    const inst = await findById("institutions", sub.institution_id);
    if (!inst || !inst.is_active) continue;
    await update("institutions", { id: inst.id }, { is_active: false });
    await update("institution_subscriptions", { id: sub.id }, { status: "expired", blocked_at: now });
    if (sub.contact_phone) await sendBlockedNotification(sub.contact_phone, inst.name);
    blocked += 1;
  }
  if (blocked) logger.warn(`Billing: ${blocked} overdue institution(s) blocked`);
}

// ───────────────────────── student fees ─────────────────────────

/** On the 10th students whose month is unpaid are blocked until they pay (parents are told). */
export async function runStudentBilling() {
  const today = tashkentNow();
  if (today.getUTCDate() !== 10) return;
  const deadline = `${ymd(today).slice(0, 8)}10`;
  const students = await db("users as u")
    .join("institutions as i", "i.id", "u.institution_id")
    .where({ "u.role": "student", "u.is_active": where("users", { is_active: true }).is_active })
    .whereNotNull("u.next_payment_date")
    .select("u.id", "u.first_name", "u.last_name", "u.parent_phone_number", "u.parent_telegram_chat_id", "u.next_payment_date", "i.name as institution_name");

  let blocked = 0;
  for (const s of hydrateAll("users", students)) {
    if (!s.parent_phone_number && !s.parent_telegram_chat_id) continue;
    if (String(s.next_payment_date).slice(0, 10) > deadline) continue;
    const name = `${s.first_name} ${s.last_name || ""}`.trim();
    await update("users", { id: s.id }, { is_active: false });
    await sendParentBlockedNotification(s.parent_phone_number, name, s.institution_name, s.parent_telegram_chat_id);
    blocked += 1;
  }
  if (blocked) logger.info(`Student billing: ${blocked} blocked`);
}

const REMIND_DAYS = [3, 0]; // 3 days before the payment day, and on the day
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The coming date (today or later) with day-of-month `day`, clamped to short months. */
function nextDayOfMonth(today, day) {
  const [y, m] = today.split("-").map(Number);
  for (const [yy, mm] of [[y, m], m === 12 ? [y + 1, 1] : [y, m + 1]]) {
    const last = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    const date = `${yy}-${String(mm).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
    if (date >= today) return date;
  }
  return null;
}

/**
 * Parents get a reminder 3 days before their child's payment day and on the day itself
 * (Telegram, or SMS when they haven't linked the bot). The payment day is the student's next
 * payment date, moved a month on every payment; before the first payment, their group's payment day.
 */
export async function remindParentPayments() {
  const today = localDate();
  const students = hydrateAll(
    "users",
    await db("users as u")
      .join("institutions as i", "i.id", "u.institution_id")
      .where("u.role", "student")
      .where("i.is_active", where("institutions", { is_active: true }).is_active)
      .where((q) => q.whereNotNull("u.parent_telegram_chat_id").orWhereNotNull("u.parent_phone_number"))
      .select(
        "u.id", "u.first_name", "u.last_name", "u.institution_id", "u.is_active", "u.monthly_fee", "u.next_payment_date",
        "u.parent_phone_number", "u.parent_telegram_chat_id", "i.name as institution_name", "i.default_monthly_fee"
      )
  );
  if (!students.length) return;

  const enrollments = new Map();
  const rows = await db("group_students as gs")
    .join("groups as g", "g.id", "gs.group_id")
    .select("gs.student_id", "gs.payment_day", "gs.is_active", "gs.custom_monthly_fee", "g.monthly_fee");
  for (const r of rows) {
    if (r.is_active === false || r.is_active === 0) continue;
    if (!enrollments.has(r.student_id)) enrollments.set(r.student_id, []);
    enrollments.get(r.student_id).push(r);
  }
  const paidLately = new Set(
    (await db("payments").where("status", "completed").where("payment_date", ">=", localDate(new Date(), -25)).distinct("student_id")).map((r) => r.student_id)
  );

  let sent = 0;
  for (const s of students) {
    const groups = enrollments.get(s.id) || [];
    let dueDate = null;
    let blocks = false;
    if (s.next_payment_date) {
      dueDate = String(s.next_payment_date).slice(0, 10);
      // The billing job blocks unpaid students on the 10th
      blocks = s.is_active !== false && dueDate.endsWith("-10");
    } else {
      // No payment recorded yet: the group's payment day, unless something was paid lately
      const days = groups.map((g) => Number(g.payment_day)).filter((d) => d >= 1 && d <= 31);
      if (!days.length || paidLately.has(s.id)) continue;
      dueDate = nextDayOfMonth(today, Math.min(...days));
    }
    if (!dueDate || dueDate < today) continue;
    const daysLeft = daysBetween(today, dueDate);
    if (!REMIND_DAYS.includes(daysLeft)) continue;
    if (!(await kv.claim(`remind:${s.id}:${dueDate}:${daysLeft}`, 4 * 86_400))) continue;

    let amount = Number(s.monthly_fee) || groups.reduce((sum, g) => sum + (Number(g.custom_monthly_fee ?? g.monthly_fee) || 0), 0);
    if (!amount) amount = Number(s.default_monthly_fee) || 0;
    if (await sendDueReminder(s, { amount, dueDate, daysLeft, institutionName: s.institution_name, blocks })) sent += 1;
  }
  if (sent) logger.info(`Parent payment reminders: ${sent} sent`);
}

// ───────────────────────── gamification ─────────────────────────

/** Leaderboard events past their end date stop accepting points. */
export async function closeExpiredLeaderboards() {
  const n = await db("leaderboard_events")
    .where("is_active", where("leaderboard_events", { is_active: true }).is_active)
    .where("end_date", "<", new Date())
    .update(where("leaderboard_events", { is_active: false }));
  if (n) logger.info(`Leaderboards: ${n} expired event(s) closed`);
}

const CYCLE_DAYS = 14;

/** Every 14 days the best-rated teacher(s) of the period get an award. */
export async function processTeacherRatingCycle() {
  const now = new Date();
  const [last] = hydrateAll("rating_cycles", await db("rating_cycles").orderBy("end_date", "desc").limit(1));
  if (last && (now - new Date(last.end_date)) / 86_400_000 < CYCLE_DAYS - 1) return;
  const start = new Date(now.getTime() - CYCLE_DAYS * 86_400_000);
  const cycle = await insert("rating_cycles", { start_date: start, end_date: now, is_processed: 1 });
  const ratings = await db("teacher_ratings").where("created_at", ">=", start).where("created_at", "<=", now).groupBy("teacher_id").select("teacher_id").avg({ a: "rating" });
  if (!ratings.length) return;
  const best = Math.max(...ratings.map((r) => Number(r.a)));
  for (const r of ratings.filter((x) => Number(x.a) === best)) {
    await insert("teacher_awards", { teacher_id: r.teacher_id, cycle_id: cycle.id, award_title: "Top Rated Teacher of the Cycle", award_date: now });
  }
  logger.info(`Rating cycle ${cycle.id}: awarded teacher(s) with average ${best.toFixed(2)}`);
}

// ───────────────────────── scheduler ─────────────────────────

const SCHEDULE = [
  { name: "subscription-reminders", hour: 9, minute: 0, run: remindUpcomingSubscriptions },
  { name: "subscription-blocking", hour: 9, minute: 5, run: blockOverdueSubscriptions },
  { name: "parent-payment-reminders", hour: 8, minute: 30, run: remindParentPayments },
  { name: "student-billing", hour: 10, minute: 0, run: runStudentBilling },
  { name: "leaderboard-close", hour: 0, minute: 10, run: closeExpiredLeaderboards },
  { name: "teacher-rating-cycle", hour: 0, minute: 0, weekday: 1, run: processTeacherRatingCycle },
];

async function tick() {
  const t = tashkentNow();
  for (const job of SCHEDULE) {
    if (t.getUTCHours() !== job.hour || t.getUTCMinutes() !== job.minute) continue;
    if (job.weekday != null && t.getUTCDay() !== job.weekday) continue;
    if (!(await kv.claim(`job:${job.name}:${ymd(t)}`, 2 * 3600))) continue;
    job.run().catch((err) => logger.error(`Job ${job.name} failed: ${err.message}`));
  }
}

export function startJobs() {
  const timer = setInterval(() => tick().catch((err) => logger.error(`Scheduler: ${err.message}`)), 60_000);
  timer.unref();
  logger.info("Scheduled jobs: " + SCHEDULE.map((j) => `${j.name}@${String(j.hour).padStart(2, "0")}:${String(j.minute).padStart(2, "0")}`).join(", ") + " (Asia/Tashkent)");
}

/** Run a job by name now (used by `npm run job <name>`). */
export async function runJob(name) {
  const job = SCHEDULE.find((j) => j.name === name);
  if (!job) throw new Error(`Unknown job "${name}". Known: ${SCHEDULE.map((j) => j.name).join(", ")}`);
  await job.run();
}
