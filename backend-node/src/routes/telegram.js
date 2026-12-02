/**
 * /telegram/webhook — the EduComfort bot: website sign-in confirmation and
 * linking parents (by their phone) to their children's notifications.
 */
import crypto from "node:crypto";
import { createRouter } from "../lib/router.js";
import { db, where, findById } from "../db/index.js";
import { forbidden } from "../lib/errors.js";
import { settings } from "../config.js";
import { kv } from "../lib/kv.js";
import { logger } from "../lib/logger.js";
import { sendTelegramMessage } from "../services/sms.js";
import * as telegramLogin from "../services/telegramLogin.js";
import { whereLogin } from "../services/users.js";

const router = createRouter();
const CONTACT_KEYBOARD = {
  keyboard: [[{ text: "📱 Raqamni yuborish", request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
};
const REMOVE_KEYBOARD = { remove_keyboard: true };

/** +998XXXXXXXXX from anything Telegram sends ("998901234567", "+998 90 ..."). */
export function normalizeTelegramPhone(phone) {
  if (!phone) return "";
  const clean = String(phone).replace(/[^\d+]/g, "");
  if (clean.startsWith("998") && clean.length === 12) return "+" + clean;
  if (clean.length === 9 && !clean.startsWith("+")) return "+998" + clean;
  return clean.startsWith("+") ? clean : "+" + clean;
}

const send = (chatId, text, replyMarkup) => sendTelegramMessage(chatId, text, replyMarkup ? { reply_markup: replyMarkup } : {});

function secretMatches(received) {
  const expected = settings.TELEGRAM_WEBHOOK_SECRET;
  if (!expected) return false;
  const a = Buffer.from(String(received || ""));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.post("/webhook", async (req) => {
  if (!secretMatches(req.get("X-Telegram-Bot-Api-Secret-Token"))) throw forbidden("Forbidden");
  return processTelegramUpdate(req.body || {});
});

export async function processTelegramUpdate(update) {
  const message = update.message;
  const chatId = message?.chat?.id;
  if (!message || !chatId) return { ok: true };
  const text = message.text || "";

  if (text.startsWith("/start")) {
    const arg = text.split(/\s+/)[1] || "";
    if (arg.startsWith(telegramLogin.START_PREFIX)) return startSiteLogin(chatId, arg.slice(telegramLogin.START_PREFIX.length));
    // /start inst_<id> — the institution's own bot link
    const inst = arg.match(/^inst_(\d+)$/);
    if (inst) await kv.setex(`tg_session:${chatId}`, 3600, inst[1]);
    await send(chatId, "EduComfort tizimiga xush kelibsiz! O'z farzandingizga oid ma'lumotlarni qabul qilish uchun telefon raqamingizni yuboring:", CONTACT_KEYBOARD);
    return { ok: true };
  }

  if (message.contact) {
    const contact = message.contact;
    if (!contact.phone_number) return { ok: true };
    // Only the sender's own contact counts (Telegram has verified that number)
    if (!message.from?.id || contact.user_id !== message.from.id) {
      await send(chatId, 'Iltimos, "📱 Raqamni yuborish" tugmasi orqali o\'z raqamingizni yuboring.');
      return { ok: true };
    }
    const phone = normalizeTelegramPhone(contact.phone_number);
    const nonce = await telegramLogin.pendingNonceForChat(chatId);
    if (nonce) return finishSiteLogin(chatId, nonce, phone);
    return linkParent(chatId, phone);
  }
  return { ok: true };
}

async function startSiteLogin(chatId, nonce) {
  const code = await telegramLogin.bindChat(chatId, nonce);
  if (!code) {
    await send(chatId, "Kirish havolasi eskirgan. Saytda Telegram tugmasini qaytadan bosing.");
    return { ok: true };
  }
  await send(
    chatId,
    `EduComfort saytiga kirish. Tasdiqlash kodi: ${code}\n\nKod saytdagi kod bilan bir xil ekanini tekshiring. Agar kirishni siz boshlamagan bo'lsangiz, raqamingizni yubormang.\n\nKirish uchun telefon raqamingizni yuboring:`,
    CONTACT_KEYBOARD
  );
  return { ok: true };
}

async function finishSiteLogin(chatId, nonce, phone) {
  const user = await whereLogin(db("users"), phone).where(where("users", { is_active: true })).first("id", "first_name");
  let text;
  if (!(await telegramLogin.complete(chatId, nonce, user?.id))) text = "Kirish havolasi eskirgan. Saytda Telegram tugmasini qaytadan bosing.";
  else if (user) text = `✅ Xush kelibsiz, ${user.first_name}! Saytga qayting — kirish tasdiqlandi.`;
  else text = "Bu raqamga biriktirilgan hisob topilmadi. Login ma'lumotlarini muassasangiz administratoridan oling.";
  await send(chatId, text, REMOVE_KEYBOARD);
  return { ok: true };
}

async function linkParent(chatId, phone) {
  const instId = parseInt((await kv.get(`tg_session:${chatId}`)) || "", 10);
  if (!Number.isFinite(instId)) {
    await send(chatId, "Sessiya tugagan yoki noto'g'ri havola orqali kirdingiz. Iltimos, o'quv markazingiz taqdim etgan maxsus havola orqali qaytadan kiring.", REMOVE_KEYBOARD);
    return { ok: true };
  }
  const students = await db("users")
    .where({ role: "student", institution_id: instId, ...where("users", { is_active: true }) })
    .whereNotNull("parent_phone_number")
    .select("id", "first_name", "last_name", "parent_phone_number");
  const matched = students.filter((s) => {
    const p = normalizeTelegramPhone(s.parent_phone_number);
    return p === phone || p.endsWith(phone.slice(-9));
  });
  if (!matched.length) {
    await send(chatId, "Kechirasiz, ushbu telefon raqamga biriktirilgan o'quvchi bu o'quv markazidan topilmadi. Iltimos, telefon raqamingizni tekshiring.", REMOVE_KEYBOARD);
    return { ok: true };
  }
  await db("users").whereIn("id", matched.map((s) => s.id)).update({ parent_telegram_chat_id: String(chatId) });
  const names = matched.map((s) => `${s.first_name} ${s.last_name || ""}`.trim());
  await send(chatId, `Muvaffaqiyatli! Siz ${names.join(", ")} uchun Telegram xabarnomalar qabul qilasiz.`, REMOVE_KEYBOARD);
  logger.info(`Telegram chat linked to ${matched.length} student(s) of institution ${instId}`);
  return { ok: true };
}

/** Telegram reminder to a student's parents (linked parent accounts or the student's parent chat). */
export async function sendPaymentReminderTelegram(studentId) {
  const student = await findById("users", studentId);
  if (!student) return false;
  const parents = await db("parent_students as l").join("users as p", "p.id", "l.parent_id").where("l.student_id", studentId).whereNotNull("p.parent_telegram_chat_id").select("p.parent_telegram_chat_id");
  const chats = new Set(parents.map((p) => p.parent_telegram_chat_id));
  if (!chats.size && student.parent_telegram_chat_id) chats.add(student.parent_telegram_chat_id);
  for (const chat of chats) {
    await send(chat, `🚨 ${student.first_name} ${student.last_name || ""} uchun to'lov muddati keldi. Iltimos, o'z vaqtida to'lovni amalga oshiring.`);
  }
  return chats.size > 0;
}

export default router;
