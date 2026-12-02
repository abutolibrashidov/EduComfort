/** Eskiz SMS (https://notify.eskiz.uz) and Telegram notifications. Never throws. */
import { settings } from "../config.js";
import { logger } from "../lib/logger.js";

const ESKIZ_AUTH_URL = "https://notify.eskiz.uz/api/auth/login";
const ESKIZ_SEND_URL = "https://notify.eskiz.uz/api/message/sms/send";
let eskizToken = null;

const money = (amount) => Math.trunc(Number(amount) || 0).toLocaleString("en-US");

async function getToken() {
  if (!settings.ESKIZ_EMAIL || !settings.ESKIZ_PASSWORD) {
    logger.warn("ESKIZ_EMAIL yoki ESKIZ_PASSWORD sozlanmagan — SMS yuborilmaydi");
    return null;
  }
  try {
    const res = await fetch(ESKIZ_AUTH_URL, {
      method: "POST",
      body: new URLSearchParams({ email: settings.ESKIZ_EMAIL, password: settings.ESKIZ_PASSWORD }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    eskizToken = (await res.json())?.data?.token || null;
    if (eskizToken) logger.info("Eskiz SMS: token muvaffaqiyatli olindi");
    return eskizToken;
  } catch (err) {
    logger.error(`Eskiz token olishda xato: ${err.message}`);
    return null;
  }
}

async function postSms(token, phone, message) {
  return fetch(ESKIZ_SEND_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: new URLSearchParams({ mobile_phone: phone, message, from: "4546", callback_url: "" }),
    signal: AbortSignal.timeout(15_000),
  });
}

export async function sendSms(phone, message) {
  if (!phone) {
    logger.warn("Telefon raqami ko'rsatilmagan — SMS yuborilmaydi");
    return false;
  }
  const number = String(phone).replace(/[\s-]/g, "").replace(/^\+/, "");
  let token = eskizToken || (await getToken());
  if (!token) {
    // Without Eskiz credentials (development) the SMS is only logged
    logger.info(`[DEV SMS] → ${number}: ${message}`);
    return true;
  }
  try {
    let res = await postSms(token, number, message);
    if (res.status === 401) {
      token = await getToken();
      if (!token) return false;
      res = await postSms(token, number, message);
    }
    if (!res.ok) {
      eskizToken = null;
      logger.error(`Eskiz HTTP xatosi (${res.status}): ${await res.text()}`);
      return false;
    }
    const result = await res.json();
    if (result.status === "waiting") {
      logger.info(`SMS yuborildi → ${number}`);
      return true;
    }
    logger.warn(`Eskiz noma'lum holat qaytardi: ${JSON.stringify(result)}`);
    return false;
  } catch (err) {
    logger.error(`SMS yuborishda xato: ${err.message}`);
    return false;
  }
}

export async function sendTelegramMessage(chatId, text, extra = {}) {
  if (!settings.TELEGRAM_BOT_TOKEN || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${settings.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, ...extra }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok;
  } catch (err) {
    logger.error(`Telegram yuborishda xato: ${err.message}`);
    return false;
  }
}

export const sendPaymentReminder = (phone, institutionName, amount, dueDate) =>
  sendSms(
    phone,
    `EduComfort: Hurmatli ${institutionName}, ertaga ${dueDate} sanasida oylik obuna to'lovi muddati tugaydi. ` +
      `To'lov miqdori: ${money(amount)} so'm. To'lovni o'z vaqtida amalga oshiring, aks holda tizim avtomatik bloklanadi. ` +
      `Muammo bo'lsa: support@educomfort.uz`
  );

export const sendBlockedNotification = (phone, institutionName) =>
  sendSms(
    phone,
    `EduComfort: Hurmatli ${institutionName}, oylik to'lov amalga oshirilmagani sababli tizimingiz vaqtincha bloklandi. ` +
      `To'lovdan so'ng platforma egasiga murojaat qiling: support@educomfort.uz`
  );

export const sendUnblockedNotification = (phone, institutionName) =>
  sendSms(
    phone,
    `EduComfort: Hurmatli ${institutionName}, tizimingiz muvaffaqiyatli faollashtirildi. EduComfort platformasidan foydalanishingiz mumkin. Rahmat!`
  );

export const sendPaymentConfirmed = (phone, institutionName, amount, nextDate) =>
  sendSms(
    phone,
    `EduComfort: Hurmatli ${institutionName}, ${money(amount)} so'mlik to'lovingiz qabul qilindi. Keyingi to'lov sanasi: ${nextDate}. Rahmat!`
  );

/** Parent reminder: Telegram first, SMS as fallback. */
export async function sendParentPaymentReminder(phone, studentName, amount, daysLeft, institutionName, telegramChatId) {
  const when = daysLeft > 0 ? `bu oyning 10-sanasigacha (${daysLeft} kun qoldi)` : daysLeft === 0 ? "bugun" : "zudlik bilan";
  const message =
    `🏛 [${institutionName}]\nHurmatli ota-ona, farzandingiz ${studentName} uchun oylik to'lovni ${when} amalga oshirishingizni so'raymiz. ` +
    `To'lov miqdori: ${money(amount)} so'm. Aks holda 10-sanada tizim bloklanadi.`;
  if (telegramChatId && (await sendTelegramMessage(telegramChatId, message))) return true;
  return sendSms(phone, message);
}

export async function sendParentBlockedNotification(phone, studentName, institutionName, telegramChatId) {
  const message =
    `🏛 [${institutionName}]\nDiqqat! Oylik to'lov amalga oshirilmaganligi sababli farzandingiz ${studentName}ning tizimdagi hisobi vaqtincha bloklandi. ` +
    `Iltimos, o'quv markaziga murojaat qiling.`;
  if (telegramChatId && (await sendTelegramMessage(telegramChatId, message))) return true;
  return sendSms(phone, message);
}

/** dd.mm.yyyy */
export function uzDate(d) {
  const x = new Date(d);
  return `${String(x.getUTCDate()).padStart(2, "0")}.${String(x.getUTCMonth() + 1).padStart(2, "0")}.${x.getUTCFullYear()}`;
}
