/**
 * /receipts — card-payment receipts parents sent to the Telegram bot.
 * The center's finance staff look at the photo and approve (records the payment and tells
 * the parent "oylik to'lov to'landi") or reject it with a reason.
 */
import { createRouter } from "../lib/router.js";
import { db, findById, hydrate, transaction, update } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, paging } from "../lib/params.js";
import { logger } from "../lib/logger.js";
import { localDate } from "../lib/time.js";
import { requireUser } from "../middleware/auth.js";
import { recordStudentPayment } from "../services/studentPayments.js";
import { notifyReceiptDecision } from "../services/parentNotify.js";
import { downloadFile } from "../services/telegramBot.js";

const router = createRouter();
router.use(requireUser);

const FINANCE_ROLES = ["super_admin", "admin", "staff", "institution_admin", "school_owner", "school_principal"];
const STATUSES = ["pending", "approved", "rejected"];

function requireFinance(user) {
  if (!user.is_platform_admin && !(FINANCE_ROLES.includes(user.role) && user.institution_id)) throw forbidden("Access denied");
}

/** Receipts the user may see: their institution's (platform admins: all). */
function scoped(user) {
  const q = db("payment_receipts as r").leftJoin("users as s", "s.id", "r.student_id");
  return user.is_platform_admin ? q : q.where("r.institution_id", user.institution_id);
}

const COLS = [
  "r.*",
  "s.first_name as s_first",
  "s.last_name as s_last",
  "s.parent_name",
  "s.parent_phone_number",
  "s.monthly_fee as s_fee",
  "s.next_payment_date as s_next",
];

function serialize(row) {
  const r = hydrate("payment_receipts", row);
  return {
    id: r.id,
    student_id: r.student_id,
    student_name: `${row.s_first || ""} ${row.s_last || ""}`.trim() || null,
    parent_name: row.parent_name || null,
    parent_phone_number: row.parent_phone_number || null,
    amount: r.amount,
    monthly_fee: row.s_fee ?? null,
    next_payment_date: row.s_next ? hydrate("users", { next_payment_date: row.s_next }).next_payment_date : null,
    file_type: r.file_type,
    status: r.status,
    reject_reason: r.reject_reason,
    reviewed_by_id: r.reviewed_by_id,
    reviewed_at: r.reviewed_at,
    payment_id: r.payment_id,
    created_at: r.created_at,
  };
}

async function scopedReceipt(req) {
  const row = await scoped(req.user).where("r.id", intParam(req.params.id, "id")).select(COLS).first();
  if (!row) throw notFound("Chek topilmadi");
  return row;
}

router.get("/", async (req) => {
  requireFinance(req.user);
  const { skip, limit } = paging(req.query, { limit: 100 });
  let q = scoped(req.user).select(COLS);
  if (STATUSES.includes(req.query.status)) q = q.where("r.status", req.query.status);
  const rows = await q.orderBy("r.id", "desc").offset(skip).limit(limit);
  return rows.map(serialize);
});

router.get("/pending-count", async (req) => {
  requireFinance(req.user);
  const row = await scoped(req.user).where("r.status", "pending").count({ c: "*" }).first();
  return { count: Number(row?.c || 0) };
});

// Receipt images stay in Telegram; recently viewed ones are kept in memory for a while
const fileCache = new Map();
const CACHE_MAX = 40;

router.get("/:id/file", async (req, res) => {
  requireFinance(req.user);
  const row = await scopedReceipt(req);
  let file = fileCache.get(row.telegram_file_id);
  if (!file) {
    const got = row.telegram_file_id ? await downloadFile(row.telegram_file_id) : null;
    if (!got) throw notFound("Chek rasmi topilmadi (Telegram bot ulanmagan bo'lishi mumkin)");
    file = { buffer: got.buffer, type: row.file_type || (got.path.endsWith(".pdf") ? "application/pdf" : "image/jpeg") };
    fileCache.set(row.telegram_file_id, file);
    if (fileCache.size > CACHE_MAX) fileCache.delete(fileCache.keys().next().value);
  }
  res.set("Cache-Control", "private, max-age=600");
  res.type(file.type).send(file.buffer);
});

/** Approve: record the payment (moves the next due date, unblocks) and tell the parent. */
router.post("/:id/approve", async (req) => {
  requireFinance(req.user);
  const row = await scopedReceipt(req);
  if (row.status !== "pending") throw badRequest("Bu chek allaqachon ko'rib chiqilgan");
  const amount = Number(req.body?.amount ?? row.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw badRequest("To'lov summasini kiriting");
  const student = await findById("users", row.student_id);
  if (!student) throw notFound("O'quvchi topilmadi");

  const { payment, nextDate } = await transaction(async (trx) => {
    // Claim the receipt first so two admins can't approve it twice
    const claimed = await update("payment_receipts", { id: row.id, status: "pending" }, { status: "approved", amount, reviewed_by_id: req.user.id, reviewed_at: new Date() }, trx);
    if (!claimed) throw badRequest("Bu chek allaqachon ko'rib chiqilgan");
    const out = await recordStudentPayment(
      student,
      { amount, method: "card", date: localDate(), description: "Telegram bot orqali yuborilgan chek (karta)", status: "completed" },
      trx
    );
    await update("payment_receipts", { id: row.id }, { payment_id: out.payment.id }, trx);
    // The oldest unpaid monthly fee (school classes keep these) is now paid
    const fee = await trx("monthly_fees").where("student_id", student.id).whereNotIn("status", ["paid", "cancelled"]).orderBy("due_date").first();
    if (fee) {
      await update("monthly_fees", { id: fee.id }, { status: amount >= Number(fee.amount || 0) ? "paid" : "partial", paid_at: new Date(), payment_id: out.payment.id }, trx);
    }
    return out;
  });
  logger.info(`Receipt ${row.id} approved by user ${req.user.id} (payment ${payment.id})`);
  notifyReceiptDecision({ ...row, amount }, true, { nextDate });
  return serialize(await scopedReceipt(req));
});

router.post("/:id/reject", async (req) => {
  requireFinance(req.user);
  const row = await scopedReceipt(req);
  if (row.status !== "pending") throw badRequest("Bu chek allaqachon ko'rib chiqilgan");
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 255) : "";
  const claimed = await update("payment_receipts", { id: row.id, status: "pending" }, { status: "rejected", reject_reason: reason || null, reviewed_by_id: req.user.id, reviewed_at: new Date() });
  if (!claimed) throw badRequest("Bu chek allaqachon ko'rib chiqilgan");
  notifyReceiptDecision(row, false, { reason: reason || null });
  return serialize(await scopedReceipt(req));
});

export default router;
