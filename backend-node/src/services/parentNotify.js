/**
 * Messages the parent bot sends on its own: attendance, payment reminders, "thank you" for a payment
 * and the result of a checked receipt. Parents are reached through the Telegram chat linked to
 * their child (users.parent_telegram_chat_id); payment reminders fall back to SMS.
 * Callers never wait for these and nothing here throws.
 */
import { db, findById } from "../db/index.js";
import { logger } from "../lib/logger.js";
import { hhmm, localDate } from "../lib/time.js";
import { botEnabled, esc, sendMessage } from "./telegramBot.js";
import { sendSms } from "./sms.js";

export const money = (amount) => Math.round(Number(amount) || 0).toLocaleString("ru-RU").replace(/[\u00a0\u202f]/g, " ");

/** "2026-12-15" → "15.12.2026" */
export const uzDay = (date) => {
  const s = String(date || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : s;
};

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
export const monthName = (date) => MONTHS[Number(String(date).slice(5, 7)) - 1] || "";

export const fullName = (u) => `${u?.first_name || ""} ${u?.last_name || ""}`.trim();

/** "Inline" button that opens the payment flow for one child. */
export const payButton = (studentId) => ({ inline_keyboard: [[{ text: "💳 To'lov qilish", callback_data: `pay:${studentId}` }]] });

// ───────────────────────── fee and due date ─────────────────────────

/** Active groups of a student with name, fee and lesson time. */
export async function studentGroups(studentId) {
  const rows = await db("group_students as gs")
    .join("groups as g", "g.id", "gs.group_id")
    .leftJoin("users as t", "t.id", "g.teacher_id")
    .where("gs.student_id", studentId)
    .select("g.id", "g.name", "g.monthly_fee", "g.days_of_week", "g.start_time", "g.end_time", "gs.payment_day", "gs.is_active", "gs.custom_monthly_fee", "t.first_name as t_first", "t.last_name as t_last");
  return rows.filter((r) => r.is_active === null || r.is_active === undefined || Boolean(r.is_active));
}

/**
 * What a parent owes and by when: { amount, dueDate: "YYYY-MM-DD" | null }.
 * The due date is the student's next payment date (moved a month forward on every payment);
 * before the first payment it is this month's payment day of their group.
 */
export async function studentDue(student, groups = null) {
  const gs = groups || (await studentGroups(student.id));
  let amount = Number(student.monthly_fee) || 0;
  if (!amount) amount = gs.reduce((sum, g) => sum + (Number(g.custom_monthly_fee ?? g.monthly_fee) || 0), 0);
  if (!amount && student.institution_id) {
    const inst = await findById("institutions", student.institution_id);
    amount = Number(inst?.default_monthly_fee) || 0;
  }
  let dueDate = student.next_payment_date ? String(student.next_payment_date).slice(0, 10) : null;
  if (!dueDate) {
    const days = gs.map((g) => Number(g.payment_day)).filter((d) => d >= 1 && d <= 31);
    if (days.length) {
      const today = localDate();
      dueDate = `${today.slice(0, 8)}${String(Math.min(...days)).padStart(2, "0")}`;
    }
  }
  return { amount, dueDate };
}

/** True when the student paid within the last 25 days (used before a next payment date exists). */
export async function paidRecently(studentId) {
  const since = localDate(new Date(), -25);
  const row = await db("payments").where("student_id", studentId).where("status", "completed").where("payment_date", ">=", since).first("id");
  return Boolean(row);
}

// ───────────────────────── attendance ─────────────────────────

const ATTENDANCE_TEXT = {
  present: (n) => `✅ Farzandingiz <b>${n}</b> darsga keldi.`,
  late: (n) => `⏰ Farzandingiz <b>${n}</b> darsga kechikib keldi.`,
  absent: (n) => `❌ Farzandingiz <b>${n}</b> bugun darsga kelmadi.`,
  excused: (n) => `📝 Farzandingiz <b>${n}</b> bugun darsga sababli kelmadi.`,
};

export function attendanceMessage({ name, group, time, date, status }) {
  const make = ATTENDANCE_TEXT[status] || ATTENDANCE_TEXT.present;
  return `${make(esc(name))}\n📚 ${esc(group)}${time ? ` · ${time}` : ""}\n📅 ${uzDay(date)}`;
}

/**
 * changes: [{ studentId, groupId, date, status }] — new marks or changed statuses only.
 * Only today's marks go out, so filling in an old register doesn't flood parents.
 */
export function notifyAttendance(changes) {
  if (!botEnabled() || !changes?.length) return;
  const today = localDate();
  const todays = changes.filter((c) => String(c.date).slice(0, 10) === today);
  if (!todays.length) return;
  (async () => {
    const groupIds = [...new Set(todays.map((c) => c.groupId))];
    const groups = new Map((await db("groups").whereIn("id", groupIds).select("id", "name", "start_time")).map((g) => [g.id, g]));
    const students = new Map(
      (await db("users").whereIn("id", todays.map((c) => c.studentId)).whereNotNull("parent_telegram_chat_id").select("id", "first_name", "last_name", "parent_telegram_chat_id"))
        .map((s) => [s.id, s])
    );
    for (const c of todays) {
      const s = students.get(c.studentId);
      if (!s) continue;
      const g = groups.get(c.groupId);
      await sendMessage(s.parent_telegram_chat_id, attendanceMessage({ name: fullName(s), group: g?.name || "Dars", time: hhmm(g?.start_time), date: c.date, status: c.status }));
    }
  })().catch((err) => logger.error(`Attendance notify: ${err.message}`));
}

// ───────────────────────── payments ─────────────────────────

/** "Thank you" after a payment is recorded (by the admin or by an approved receipt). */
export function notifyPaymentReceived(studentId, amount, { nextDate = null, viaReceipt = false } = {}) {
  if (!botEnabled()) return;
  (async () => {
    const s = await findById("users", studentId);
    if (!s?.parent_telegram_chat_id) return;
    const lines = [
      viaReceipt ? "✅ <b>Oylik to'lov to'landi!</b>" : "✅ <b>To'lov qabul qilindi</b>",
      "",
      `👦 O'quvchi: <b>${esc(fullName(s))}</b>`,
      `💰 Summa: <b>${money(amount)} so'm</b>`,
      nextDate ? `📅 Keyingi to'lov: ${uzDay(nextDate)}` : null,
      "",
      "Oylik to'lov qilganingiz uchun rahmat! 🙏",
    ].filter((l) => l !== null);
    await sendMessage(s.parent_telegram_chat_id, lines.join("\n"));
  })().catch((err) => logger.error(`Payment notify: ${err.message}`));
}

/**
 * Reminder 3 days before the payment day and on the day itself (Telegram, SMS when the parent
 * has not linked the bot). `blocks` says the center blocks unpaid students on that date.
 */
export async function sendDueReminder(student, { amount, dueDate, daysLeft, institutionName, blocks = false }) {
  const name = fullName(student);
  const today = daysLeft <= 0;
  const text = [
    today ? "🔔 <b>Bugun to'lov kuni</b>" : "🔔 <b>Oylik to'lov eslatmasi</b>",
    "",
    `👦 Farzandingiz: <b>${esc(name)}</b>`,
    institutionName ? `🏫 ${esc(institutionName)}` : null,
    amount ? `💰 Summa: <b>${money(amount)} so'm</b>` : null,
    today ? `📅 To'lov kuni: <b>bugun, ${uzDay(dueDate)}</b>` : `📅 To'lov kuni: <b>${uzDay(dueDate)}</b> (${daysLeft} kun qoldi)`,
    blocks ? "⚠️ To'lov qilinmasa, shu kuni farzandingiz hisobi vaqtincha bloklanadi." : null,
    "",
    today ? "Oylik to'lovni bugun amalga oshirishingizni so'raymiz." : "Oylik to'lovni shu sanagacha amalga oshirishingizni so'raymiz.",
    "Karta orqali to'lash uchun pastdagi tugmani bosing 👇",
  ].filter((l) => l !== null).join("\n");
  if (student.parent_telegram_chat_id && botEnabled()) {
    const sent = await sendMessage(student.parent_telegram_chat_id, text, { reply_markup: payButton(student.id) });
    if (sent) return true;
  }
  if (!student.parent_phone_number) return false;
  const when = today ? "bugun" : `${uzDay(dueDate)} gacha`;
  const sms = `${institutionName ? `[${institutionName}] ` : ""}Hurmatli ota-ona, farzandingiz ${name} uchun oylik to'lovni ${when} amalga oshirishingizni so'raymiz.${amount ? ` Summa: ${money(amount)} so'm.` : ""}`;
  return sendSms(student.parent_phone_number, sms);
}

/**
 * "To'lov qilishingiz zarur" sent by the center's admin from the site: the child's name, what to
 * pay and a button straight to the center's card (the parent then sends the receipt here).
 * Resolves to true when the message reached the parent's chat.
 */
export async function sendPaymentRequest(student) {
  if (!botEnabled() || !student?.parent_telegram_chat_id) return false;
  const [{ amount, dueDate }, inst] = await Promise.all([studentDue(student), student.institution_id ? findById("institutions", student.institution_id) : null]);
  const text = [
    "💳 <b>To'lov qilishingiz zarur</b>",
    "",
    `👦 Farzandingiz: <b>${esc(fullName(student))}</b>`,
    inst ? `🏫 ${esc(inst.name)}` : null,
    amount ? `💰 To'lov summasi: <b>${money(amount)} so'm</b>` : null,
    dueDate ? `📅 To'lov sanasi: <b>${uzDay(dueDate)}</b>` : null,
    "",
    inst?.payment_card_number
      ? "Pastdagi tugmani bosing, markaz kartasiga to'lang va to'lov chekini (skrinshot) shu chatga yuboring 👇"
      : "Oylik to'lovni markazda amalga oshirishingizni so'raymiz.",
  ].filter((l) => l !== null).join("\n");
  const extra = inst?.payment_card_number ? { reply_markup: { inline_keyboard: [[{ text: "💳 Karta orqali to'lash", callback_data: `card:${student.id}` }]] } } : {};
  return Boolean(await sendMessage(student.parent_telegram_chat_id, text, extra));
}

/** Tell the parent what the admin decided about the receipt they sent. */
export function notifyReceiptDecision(receipt, approved, { reason = null, nextDate = null } = {}) {
  if (!botEnabled() || !receipt?.chat_id) return;
  (async () => {
    const s = await findById("users", receipt.student_id);
    if (approved) {
      const text = [
        "✅ <b>Oylik to'lov to'landi!</b>",
        "",
        `👦 O'quvchi: <b>${esc(fullName(s))}</b>`,
        `💰 Summa: <b>${money(receipt.amount)} so'm</b>`,
        nextDate ? `📅 Keyingi to'lov: ${uzDay(nextDate)}` : null,
        "",
        "Chekingiz tekshirildi va to'lov tasdiqlandi. Oylik to'lov qilganingiz uchun rahmat! 🙏",
      ].filter((l) => l !== null).join("\n");
      await sendMessage(receipt.chat_id, text);
    } else {
      const text = [
        "❌ <b>Chek tasdiqlanmadi</b>",
        "",
        `👦 O'quvchi: <b>${esc(fullName(s))}</b>`,
        reason ? `📝 Sabab: ${esc(reason)}` : null,
        "",
        "Iltimos, to'lovni tekshirib, chekni qaytadan yuboring yoki markaz bilan bog'laning.",
      ].filter((l) => l !== null).join("\n");
      await sendMessage(receipt.chat_id, text, { reply_markup: payButton(receipt.student_id) });
    }
  })().catch((err) => logger.error(`Receipt notify: ${err.message}`));
}

