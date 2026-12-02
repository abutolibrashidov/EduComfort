import { db, findById, findOne, insert } from "../db/index.js";

/**
 * Create this month's MonthlyFee for a student unless one exists.
 * Price: group fee (center) → grade level fee (school) → institution default.
 */
export async function createStudentInvoice(studentId, institutionId, { gradeLevelId = null, groupId = null } = {}, trx = db) {
  let amount = 0;
  if (groupId) {
    const group = await findById("groups", groupId, trx);
    if (group?.monthly_fee != null) amount = Number(group.monthly_fee);
  }
  if (!amount && gradeLevelId) {
    const grade = await findById("grade_levels", gradeLevelId, trx);
    if (grade?.monthly_fee != null) amount = Number(grade.monthly_fee);
  }
  if (!amount) {
    const inst = await findById("institutions", institutionId, trx);
    amount = Number(inst?.default_monthly_fee || 0);
  }

  const now = new Date();
  const month = now.getUTCMonth() + 1;
  const year = now.getUTCFullYear();
  const existing = await trx("monthly_fees")
    .where({ student_id: studentId, month, year })
    .whereNot("status", "cancelled")
    .first();
  if (existing) return existing;

  return insert(
    "monthly_fees",
    { student_id: studentId, institution_id: institutionId, amount, month, year, grade_level_id: gradeLevelId, group_id: groupId, status: "pending" },
    trx
  );
}

export { findOne };
