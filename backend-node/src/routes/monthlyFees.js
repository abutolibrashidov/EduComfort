/** /admin/monthly-fees — monthly payment obligations: view, pay, adjust. */
import { createRouter } from "../lib/router.js";
import { db, findById, hydrateAll, insert, update, transaction } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isAdminOrHigher, isPlatformOwner } from "../lib/permissions.js";
import { notifyPaymentReceived } from "../services/parentNotify.js";

const router = createRouter();
router.use(requireUser);

const FEE_STATUSES = ["pending", "paid", "overdue", "partial", "cancelled"];

function manager(user) {
  if (!isAdminOrHigher(user) && !isPlatformOwner(user)) throw forbidden("Not enough permissions");
}

async function scopedFee(req) {
  const fee = await findById("monthly_fees", intParam(req.params.feeId, "fee_id"));
  if (!fee) throw notFound("Fee not found");
  if (!isPlatformOwner(req.user) && fee.institution_id !== req.user.institution_id) throw forbidden("Access denied");
  return fee;
}

router.get("/student/:studentId", async (req) => {
  manager(req.user);
  let q = db("monthly_fees").where("student_id", intParam(req.params.studentId, "student_id"));
  if (!isPlatformOwner(req.user)) q = q.where("institution_id", req.user.institution_id);
  const fees = hydrateAll("monthly_fees", await q.orderBy([{ column: "year" }, { column: "month" }]));
  return {
    fees,
    total_debt: fees.filter((f) => f.status !== "paid").reduce((s, f) => s + Number(f.amount || 0), 0),
    total_paid: fees.filter((f) => f.status === "paid").reduce((s, f) => s + Number(f.amount || 0), 0),
  };
});

router.get("/:feeId", async (req) => scopedFee(req));

/** Mark a fee paid and record the Payment; warns (but allows) when older months are unpaid. */
router.post("/:feeId/pay", async (req) => {
  manager(req.user);
  const fee = await scopedFee(req);
  const d = validateBody(req.body, { amount: "numeric", payment_method: "string?", notes: "string?" });
  if (fee.status === "paid") throw badRequest("Bu to'lov allaqachon to'langan");
  const amount = Number(d.amount);
  if (amount <= 0) throw badRequest("Summa musbat bo'lishi kerak");

  let older = db("monthly_fees")
    .where("student_id", fee.student_id)
    .whereNotIn("status", ["paid", "cancelled"])
    .whereRaw("(year * 100 + month) < ?", [fee.year * 100 + fee.month]);
  older = fee.group_id == null ? older.whereNull("group_id") : older.where("group_id", fee.group_id);
  const olderUnpaid = Number((await older.count({ c: "*" }).first())?.c || 0);

  const payment = await transaction(async (trx) => {
    const p = await insert(
      "payments",
      {
        student_id: fee.student_id,
        amount,
        payment_method: d.payment_method || "cash",
        payment_date: new Date().toISOString().slice(0, 10),
        description: `${fee.year}-yil ${fee.month}-oy to'lovi. ${d.notes || ""}`.trim(),
        status: "completed",
      },
      trx
    );
    const patch = { status: "paid", paid_at: new Date(), payment_id: p.id };
    if (d.notes) patch.notes = d.notes;
    await update("monthly_fees", { id: fee.id }, patch, trx);
    return p;
  });
  notifyPaymentReceived(fee.student_id, amount);
  return {
    message: "To'lov muvaffaqiyatli qayd etildi",
    payment_id: payment.id,
    older_debt_count: olderUnpaid,
    warning: olderUnpaid > 0 ? `Diqqat: ${olderUnpaid} ta oldingi oy to'lanmagan!` : null,
  };
});

router.patch("/:feeId", async (req) => {
  manager(req.user);
  const fee = await scopedFee(req);
  const b = req.body || {};
  const patch = {};
  if (b.status) {
    if (!FEE_STATUSES.includes(b.status)) throw badRequest("Invalid status");
    patch.status = b.status;
  }
  if (b.notes != null) patch.notes = b.notes;
  if (b.amount != null) {
    if (Number(b.amount) < 0) throw badRequest("Summa manfiy bo'lishi mumkin emas");
    patch.amount = Number(b.amount);
  }
  await update("monthly_fees", { id: fee.id }, patch);
  return { message: "Yangilandi", fee_id: fee.id };
});

export default router;
