/** Recording a student's payment: shared by the payments page and approved Telegram receipts. */
import { findById, insert, update } from "../db/index.js";

/** One calendar month later, clamping the day (Jan 31 -> Feb 28). */
export function addOneMonth(d) {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes()));
}

/** Next due date after a payment: a month after the current one, or the coming 10th the first time. */
export function nextDueDate(student) {
  if (student.next_payment_date) return addOneMonth(new Date(student.next_payment_date));
  const now = new Date();
  const tenth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 10));
  return now.getUTCDate() <= 10 ? tenth : addOneMonth(tenth);
}

/**
 * Insert the payment (with the institution's commission), reactivate the student and move
 * the next due date forward. Runs inside `trx`. Returns { payment, nextDate: "YYYY-MM-DD" }.
 */
export async function recordStudentPayment(student, { amount, method, date, description = null, status = "completed" }, trx) {
  let commission = 0;
  if (student.institution_id) {
    const inst = await findById("institutions", student.institution_id, trx);
    if (inst) commission = amount * (inst.commission_rate ?? 0.1);
  }
  const payment = await insert(
    "payments",
    {
      student_id: student.id,
      amount,
      payment_method: method,
      payment_date: String(date).slice(0, 10),
      description,
      status,
      commission_amount: commission,
    },
    trx
  );
  // Paying reactivates the student and moves the next due date (10th of the month) forward
  const next = nextDueDate(student);
  const patch = { is_active: true, next_payment_date: next };
  if (!student.monthly_fee) patch.monthly_fee = Math.round(amount);
  await update("users", { id: student.id }, patch, trx);
  return { payment, nextDate: next.toISOString().slice(0, 10) };
}
