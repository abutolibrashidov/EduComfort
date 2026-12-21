/** /billing — platform subscriptions of institutions, SMS notices, Click/Uzum payments. */
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, transaction } from "../db/index.js";
import { HttpError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, validateBody } from "../lib/params.js";
import { logger } from "../lib/logger.js";
import { sha256 } from "../lib/security.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner, isAdminOrHigher } from "../lib/permissions.js";
import { getPlanSettings } from "../services/institutions.js";
import { sendSms, sendPaymentConfirmed, sendUnblockedNotification, sendBlockedNotification, uzDate } from "../services/sms.js";
import { clickUrl, checkClickSignature, uzumUrl, checkUzumSignature } from "../services/paymentProviders.js";

const router = createRouter();
const PLANS = ["small", "medium", "large", "enterprise"];
const DAY = 86_400_000;

function platformOwnerOnly(req, _res, next) {
  if (!isPlatformOwner(req.user)) return next(forbidden("Ruxsat berilmagan: Faqat Platforma Egasi uchun"));
  next();
}
const owner = [requireUser, platformOwnerOnly];

const subscriptionOf = (institutionId, trx) => findOne("institution_subscriptions", { institution_id: institutionId }, trx);

/** Mark the subscription paid for 30 days and reactivate the institution. */
async function markPaid(sub, inst) {
  const now = new Date();
  const next = new Date(now.getTime() + 30 * DAY);
  await transaction(async (trx) => {
    await update("institution_subscriptions", { id: sub.id }, { payment_received_at: now, next_billing_date: next, status: "active", blocked_at: null }, trx);
    await update("institutions", { id: inst.id }, { is_active: true }, trx);
  });
  if (sub.contact_phone) await sendPaymentConfirmed(sub.contact_phone, inst.name, sub.monthly_price || 0, uzDate(next));
  return { now, next };
}

/**
 * Record a provider callback once. False when this exact payment was already processed, so a
 * captured, correctly signed callback cannot be replayed to switch a subscription back on.
 */
async function firstDelivery(provider, externalId, institutionId) {
  try {
    await db("payment_webhook_events").insert({ provider, external_id: String(externalId).slice(0, 128), institution_id: institutionId });
    return true;
  } catch (err) {
    if (/unique|duplicate/i.test(String(err.message))) return false;
    throw err;
  }
}

/** Institution admins may only create links for their own institution. */
function requireOwnInstitution(user, institutionId) {
  if (isPlatformOwner(user)) return;
  if (!isAdminOrHigher(user) || user.institution_id !== institutionId) throw forbidden("Access denied");
}

router.get("/plans", async () => {
  const s = await getPlanSettings();
  return [
    { id: "small", name: "🌱 Kichik Markaz", price: s.small_price, student_limit: s.small_limit, features: ["Barcha imkoniyatlar", "Gamifikatsiya"], description: `${s.small_limit} tagacha o'quvchisi bor markazlar uchun` },
    { id: "medium", name: "🌿 O'rta Markaz", price: s.medium_price, student_limit: s.medium_limit, features: ["Barcha imkoniyatlar", "Gamifikatsiya"], description: `${s.small_limit + 1} dan ${s.medium_limit} tagacha o'quvchi uchun` },
    { id: "large", name: "🌳 Yirik Markaz", price: s.large_price, student_limit: s.large_limit, features: ["Barcha imkoniyatlar", "Cheklanmagan o'qituvchilar"], description: `${s.medium_limit + 1} dan ${s.large_limit} tagacha o'quvchi uchun` },
    { id: "enterprise", name: "🏢 Korporativ", price: s.enterprise_price, student_limit: s.enterprise_limit, features: ["Barcha imkoniyatlar", "Ustuvor qo'llab-quvvatlash"], description: `${s.large_limit} dan ortiq o'quvchilar uchun` },
  ];
});

router.get("/subscriptions", ...owner, async () => {
  const rows = await db("institution_subscriptions as s").join("institutions as i", "i.id", "s.institution_id").select("s.*", "i.name as institution_name", "i.is_active as inst_active");
  return hydrateAll("institution_subscriptions", rows).map((s) => ({
    institution_id: s.institution_id,
    institution_name: s.institution_name,
    is_active: Boolean(s.inst_active),
    plan: s.plan,
    status: s.status,
    monthly_price: s.monthly_price,
    contact_phone: s.contact_phone,
    start_date: s.start_date,
    next_billing_date: s.next_billing_date,
    payment_received_at: s.payment_received_at,
    last_notified_at: s.last_notified_at,
    blocked_at: s.blocked_at,
    auto_renew: s.auto_renew,
  }));
});

router.post("/institutions/:institutionId/subscribe", ...owner, async (req) => {
  const id = intParam(req.params.institutionId, "institution_id");
  const body = validateBody(req.body, { plan: "string", monthly_price: "numeric", contact_phone: "string", billing_day: "int?" });
  const plan = body.plan.toLowerCase();
  if (!PLANS.includes(plan)) throw badRequest("Noto'g'ri reja. Qabul qilinadiganlar: small, medium, large, enterprise");
  const inst = await findById("institutions", id);
  if (!inst) throw notFound("Muassasa topilmadi");

  const now = new Date();
  let next;
  if (body.billing_day) {
    const day = Math.min(Number(body.billing_day), 28);
    next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, day, now.getUTCHours(), now.getUTCMinutes()));
  } else next = new Date(now.getTime() + 30 * DAY);

  const sub = await subscriptionOf(id);
  const fields = { plan, status: "active", monthly_price: Number(body.monthly_price), contact_phone: body.contact_phone, next_billing_date: next, blocked_at: null };
  await transaction(async (trx) => {
    if (sub) await update("institution_subscriptions", { id: sub.id }, fields, trx);
    else await insert("institution_subscriptions", { ...fields, institution_id: id, start_date: now }, trx);
    await update("institutions", { id }, { is_active: true }, trx);
  });
  return {
    xabar: `'${inst.name}' muassasasiga ${plan} rejasi tayinlandi`,
    institution_id: id,
    plan,
    monthly_price: Number(body.monthly_price),
    next_billing_date: uzDate(next),
  };
});

router.post("/institutions/:institutionId/record-payment", ...owner, async (req) => {
  const id = intParam(req.params.institutionId, "institution_id");
  const sub = await subscriptionOf(id);
  if (!sub) throw notFound("Bu muassasaning obunasi topilmadi");
  const inst = await findById("institutions", id);
  if (!inst) throw notFound("Muassasa topilmadi");
  const { now, next } = await markPaid(sub, inst);
  return {
    xabar: `'${inst.name}' muassasasining to'lovi qabul qilindi`,
    payment_received_at: now.toISOString(),
    next_billing_date: uzDate(next),
    sms_yuborildi: Boolean(sub.contact_phone),
  };
});

router.post("/institutions/:institutionId/unblock", ...owner, async (req) => {
  const id = intParam(req.params.institutionId, "institution_id");
  const inst = await findById("institutions", id);
  if (!inst) throw notFound("Muassasa topilmadi");
  const sub = await subscriptionOf(id);
  await update("institutions", { id }, { is_active: true });
  if (sub) await update("institution_subscriptions", { id: sub.id }, { status: "active", blocked_at: null });
  if (sub?.contact_phone) await sendUnblockedNotification(sub.contact_phone, inst.name);
  return { xabar: `'${inst.name}' muassasasi muvaffaqiyatli faollashtirildi`, sms_yuborildi: Boolean(sub?.contact_phone) };
});

router.post("/institutions/:institutionId/block", ...owner, async (req) => {
  const id = intParam(req.params.institutionId, "institution_id");
  const inst = await findById("institutions", id);
  if (!inst) throw notFound("Muassasa topilmadi");
  const sub = await subscriptionOf(id);
  await update("institutions", { id }, { is_active: false });
  if (sub) await update("institution_subscriptions", { id: sub.id }, { status: "expired", blocked_at: new Date() });
  if (sub?.contact_phone) await sendBlockedNotification(sub.contact_phone, inst.name);
  return { xabar: `'${inst.name}' muassasasi bloklandi` };
});

router.get("/my-subscription", requireUser, async (req) => {
  const instId = req.user.institution_id;
  if (!instId) throw badRequest("Siz biron muassasaga biriktirilmagansiz");
  const sub = await subscriptionOf(instId);
  const inst = await findById("institutions", instId);
  if (!sub) return { holat: "Obuna topilmadi", is_active: inst ? inst.is_active : false };

  const next = sub.next_billing_date ? new Date(sub.next_billing_date) : null;
  const fmtTime = (d) => {
    const x = new Date(d);
    return `${uzDate(x)} ${String(x.getUTCHours()).padStart(2, "0")}:${String(x.getUTCMinutes()).padStart(2, "0")}`;
  };
  return {
    muassasa_nomi: inst?.name || "",
    reja: sub.plan,
    holat: sub.status,
    is_active: inst ? inst.is_active : false,
    oylik_narx: sub.monthly_price,
    keyingi_tolov: next ? uzDate(next) : null,
    qolgan_kunlar: next ? Math.max(0, Math.floor((next.getTime() - Date.now()) / DAY)) : null,
    oxirgi_tolov: sub.payment_received_at ? uzDate(sub.payment_received_at) : null,
    bloklangan_vaqt: sub.blocked_at ? fmtTime(sub.blocked_at) : null,
  };
});

router.post("/institutions/:institutionId/send-test-sms", ...owner, async (req) => {
  const id = intParam(req.params.institutionId, "institution_id");
  const inst = await findById("institutions", id);
  if (!inst) throw notFound("Muassasa topilmadi");
  const sub = await subscriptionOf(id);
  const phone = sub?.contact_phone;
  if (!phone) throw badRequest("Ushbu muassasaning SMS raqami belgilanmagan. Avval obuna tayinlang.");
  const ok = await sendSms(phone, `EduComfort: Bu test SMS xabari. Muassasa: ${inst.name}. Tizim ishlayapti ✅`);
  return { muvaffaqiyat: ok, telefon: phone, xabar: ok ? "SMS yuborildi" : "SMS yuborishda xato (loglarga qarang)" };
});

// ───────────────────────── Click ─────────────────────────

router.post("/institutions/:institutionId/create-click-link", requireUser, async (req) => {
  const id = intParam(req.params.institutionId, "institution_id");
  requireOwnInstitution(req.user, id);
  const sub = await subscriptionOf(id);
  if (!sub) throw notFound("Ushbu muassasaga obuna tayinlanmagan. Avval reja tanlang.");
  if (!(sub.monthly_price > 0)) throw badRequest("Obuna narxi 0 dan katta bo'lishi kerak");
  return clickUrl(id, sub.monthly_price);
});

/** Click Prepare (action=0) and Complete (action=1) callbacks; form-encoded. */
router.post("/click-webhook", async (req) => {
  const data = req.body && typeof req.body === "object" ? req.body : {};
  if (!checkClickSignature(data)) return { error: -1, error_note: "Sign check error" };

  const action = parseInt(data.action ?? 0, 10);
  const transId = String(data.merchant_trans_id ?? "0");
  const institutionId = parseInt(transId, 10);
  if (!Number.isInteger(institutionId)) return { error: -5, error_note: "User does not exist" };

  const sub = await subscriptionOf(institutionId);
  const inst = await findById("institutions", institutionId);
  if (action !== 0 && action !== 1) return { error: -3, error_note: "Action not found" };
  if (!sub || !inst) return { error: -5, error_note: "User does not exist" };
  if (Number(data.amount ?? 0) !== Number(sub.monthly_price || 0)) return { error: -2, error_note: "Incorrect parameter amount" };

  if (action === 0) {
    return { click_trans_id: data.click_trans_id, merchant_trans_id: transId, merchant_prepare_id: data.click_trans_id, error: 0, error_note: "Success" };
  }
  const clickError = Number.isFinite(parseInt(data.error, 10)) ? parseInt(data.error, 10) : -1;
  if (clickError < 0) {
    return { click_trans_id: data.click_trans_id, merchant_trans_id: transId, error: -9, error_note: "Transaction cancelled" };
  }
  if (!(await firstDelivery("click", data.click_trans_id, institutionId))) {
    logger.warn(`Click callback replayed: click_trans_id=${data.click_trans_id}`);
    return { click_trans_id: data.click_trans_id, merchant_trans_id: transId, merchant_confirm_id: data.click_trans_id, error: -4, error_note: "Already paid" };
  }
  await markPaid(sub, inst);
  logger.info(`Click payment completed for institution ${institutionId}`);
  return { click_trans_id: data.click_trans_id, merchant_trans_id: transId, merchant_confirm_id: data.click_trans_id, error: 0, error_note: "Success" };
});

// ───────────────────────── Uzum ─────────────────────────

router.post("/institutions/:institutionId/create-uzum-link", requireUser, async (req) => {
  const id = intParam(req.params.institutionId, "institution_id");
  requireOwnInstitution(req.user, id);
  const sub = await subscriptionOf(id);
  if (!sub) throw notFound("Ushbu muassasaga obuna tayinlanmagan.");
  if (!(sub.monthly_price > 0)) throw badRequest("Obuna narxi noldan katta bo'lishi kerak");
  return uzumUrl(id, sub.monthly_price);
});

router.post("/uzum-webhook", async (req) => {
  const data = req.body;
  if (!data || typeof data !== "object") throw badRequest("JSON parse error");
  if (!checkUzumSignature(data, req.get("X-Uzum-Signature"))) throw new HttpError(403, "Invalid signature");

  const institutionId = parseInt(String(data.transaction_id ?? "0"), 10);
  if (!Number.isInteger(institutionId)) return { status: "error", message: "Invalid transaction ID" };
  if (data.status !== "COMPLETED") return { status: "ignored", message: "Status not completed" };

  const sub = await subscriptionOf(institutionId);
  const inst = await findById("institutions", institutionId);
  if (!sub || !inst) return { status: "error", message: "Institution not found" };
  const paidTiyin = parseInt(data.amount, 10) || 0;
  if (paidTiyin !== Math.trunc((sub.monthly_price || 0) * 100)) return { status: "error", message: "Incorrect amount" };
  // Uzum's transaction_id is the institution, so the signed body itself identifies one payment
  const paymentKey = data.payment_id || data.id || sha256(req.rawBody || JSON.stringify(data));
  if (!(await firstDelivery("uzum", paymentKey, institutionId))) {
    logger.warn(`Uzum callback replayed for institution ${institutionId}`);
    return { status: "ignored", message: "Already processed" };
  }
  await markPaid(sub, inst);
  return { status: "success", message: "Payment recorded" };
});

export default router;
