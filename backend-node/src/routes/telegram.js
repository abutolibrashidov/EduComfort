/**
 * /telegram — the EduComfort bot.
 *   POST   /webhook              updates from Telegram: website sign-in and the parent bot
 *   GET    /info                 whether the bot is on, and its username
 *   GET    /students/:id/link    a student's parent link (opens the bot, asks for the number)
 *   POST   /students/:id/payment-request   "To'lov qilishingiz zarur" to the parent, with the card button
 *   DELETE /students/:id/link    unlink the parent's Telegram from a student
 */
import crypto from "node:crypto";
import { createRouter } from "../lib/router.js";
import { db, where, findById, update } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam } from "../lib/params.js";
import { logger } from "../lib/logger.js";
import { canViewUser, isPlatformOwner, isStudent } from "../lib/permissions.js";
import { requireUser } from "../middleware/auth.js";
import * as telegramLogin from "../services/telegramLogin.js";
import * as bot from "../services/telegramBot.js";
import * as parentBot from "../services/parentBot.js";
import { sendPaymentRequest } from "../services/parentNotify.js";
import { whereLogin } from "../services/users.js";

export { normalizeTelegramPhone } from "../services/parentBot.js";

const router = createRouter();
const SITE_LOGIN_KEYBOARD = {
  keyboard: [[{ text: "📱 Raqamni yuborish", request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
};
const REMOVE_KEYBOARD = { remove_keyboard: true };

function secretMatches(received) {
  const expected = bot.webhookSecret();
  if (!expected) return false;
  const a = Buffer.from(String(received || ""));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.post("/webhook", async (req) => {
  if (!secretMatches(req.get("X-Telegram-Bot-Api-Secret-Token"))) throw forbidden("Forbidden");
  return processTelegramUpdate(req.body || {});
});

/** Handle one update. Always answers ok: an error must not make Telegram resend it forever. */
export async function processTelegramUpdate(update) {
  try {
    if (update.callback_query) {
      await parentBot.onCallback(update.callback_query);
      return { ok: true };
    }
    const message = update.message;
    const chatId = message?.chat?.id;
    if (!message || !chatId) return { ok: true };
    if (message.chat.type && message.chat.type !== "private") return { ok: true };
    const text = message.text || "";

    if (/^\/start(@\w+)?(\s|$)/.test(text)) {
      const arg = text.split(/\s+/)[1] || "";
      if (arg.startsWith(telegramLogin.START_PREFIX)) return await startSiteLogin(chatId, arg.slice(telegramLogin.START_PREFIX.length));
      await parentBot.start(message, arg);
      return { ok: true };
    }

    if (message.contact) {
      const contact = message.contact;
      if (!contact.phone_number) return { ok: true };
      // Only the sender's own contact counts (Telegram has verified that number)
      if (!message.from?.id || contact.user_id !== message.from.id) {
        await bot.sendMessage(chatId, "Iltimos, <b>«📱 Raqamni ulashish»</b> tugmasi orqali o'z raqamingizni yuboring.", { reply_markup: parentBot.SHARE_KEYBOARD });
        return { ok: true };
      }
      const phone = parentBot.normalizeTelegramPhone(contact.phone_number);
      const nonce = await telegramLogin.pendingNonceForChat(chatId);
      if (nonce) return await finishSiteLogin(chatId, nonce, phone);
      await parentBot.onContact(message, phone);
      return { ok: true };
    }

    await parentBot.onMessage(message);
  } catch (err) {
    logger.error(`Telegram update failed: ${err.stack || err.message}`);
  }
  return { ok: true };
}

async function startSiteLogin(chatId, nonce) {
  const code = await telegramLogin.bindChat(chatId, nonce);
  if (!code) {
    await bot.sendMessage(chatId, "Kirish havolasi eskirgan. Saytda Telegram tugmasini qaytadan bosing.");
    return { ok: true };
  }
  await bot.sendMessage(
    chatId,
    `EduComfort saytiga kirish. Tasdiqlash kodi: <b>${bot.esc(code)}</b>\n\nKod saytdagi kod bilan bir xil ekanini tekshiring. Agar kirishni siz boshlamagan bo'lsangiz, raqamingizni yubormang.\n\nKirish uchun telefon raqamingizni yuboring:`,
    { reply_markup: SITE_LOGIN_KEYBOARD }
  );
  return { ok: true };
}

async function finishSiteLogin(chatId, nonce, phone) {
  const user = await whereLogin(db("users"), phone).where(where("users", { is_active: true })).first("id", "first_name");
  let text;
  if (!(await telegramLogin.complete(chatId, nonce, user?.id))) text = "Kirish havolasi eskirgan. Saytda Telegram tugmasini qaytadan bosing.";
  else if (user) text = `✅ Xush kelibsiz, ${bot.esc(user.first_name)}! Saytga qayting — kirish tasdiqlandi.`;
  else text = "Bu raqamga biriktirilgan hisob topilmadi. Login ma'lumotlarini muassasangiz administratoridan oling.";
  await bot.sendMessage(chatId, text, { reply_markup: REMOVE_KEYBOARD });
  return { ok: true };
}

// ───────────────────────── for the admin site ─────────────────────────

router.get("/info", requireUser, async () => ({ enabled: bot.botEnabled(), username: bot.botEnabled() ? await bot.botUsername() : null }));

/** A student the signed-in staff member may manage. */
async function staffStudent(req) {
  const u = req.user;
  if (isStudent(u) || u.role === "parent") throw forbidden("Access denied");
  const student = await findById("users", intParam(req.params.id, "id"));
  if (!student || student.role !== "student") throw notFound("O'quvchi topilmadi");
  if (!isPlatformOwner(u) && !canViewUser(u, student)) throw forbidden("Access denied");
  return student;
}

router.get("/students/:id/link", requireUser, async (req) => {
  const student = await staffStudent(req);
  const enabled = bot.botEnabled();
  return {
    enabled,
    url: enabled ? await bot.studentLink(student.id) : null,
    linked: Boolean(student.parent_telegram_chat_id),
    parent_phone_number: student.parent_phone_number || null,
  };
});

/** "To'lov qilishingiz zarur": name, amount and the card button to the parent's chat. */
router.post("/students/:id/payment-request", requireUser, async (req) => {
  const student = await staffStudent(req);
  if (!bot.botEnabled()) throw badRequest("Telegram bot ulanmagan");
  if (!student.parent_telegram_chat_id) throw badRequest("Ota-ona Telegram botga ulanmagan");
  if (!(await sendPaymentRequest(student))) throw badRequest("Xabar yuborilmadi: ota-ona botni bloklagan bo'lishi mumkin");
  return { sent: true };
});

router.delete("/students/:id/link", requireUser, async (req) => {
  const student = await staffStudent(req);
  await update("users", { id: student.id }, { parent_telegram_chat_id: null });
  return { linked: false };
});

export default router;
