/**
 * Sign in through the Telegram bot.
 *  1. POST /auth/telegram/start -> one-time nonce, short code, t.me deep link (?start=login_<nonce>)
 *  2. The bot receives "/start login_<nonce>", shows the code, asks for the user's contact
 *  3. The shared phone is matched to an account; the nonce is marked with the user id
 *  4. The site polls GET /auth/telegram/status/<nonce> and receives the token once
 */
import crypto from "node:crypto";
import { settings } from "../config.js";
import { kv } from "../lib/kv.js";
import { logger } from "../lib/logger.js";

export const LOGIN_TTL = 300;
export const START_PREFIX = "login_";
let cachedUsername = null;

const key = (nonce) => `tg_login:${nonce}`;
const chatKey = (chatId) => `tg_login_chat:${chatId}`;

export async function botUsername() {
  if (settings.TELEGRAM_BOT_USERNAME) return settings.TELEGRAM_BOT_USERNAME.replace(/^@/, "");
  if (cachedUsername || !settings.TELEGRAM_BOT_TOKEN) return cachedUsername;
  try {
    const res = await fetch(`https://api.telegram.org/bot${settings.TELEGRAM_BOT_TOKEN}/getMe`, {
      signal: AbortSignal.timeout(10_000),
    });
    cachedUsername = (await res.json())?.result?.username || null;
  } catch (err) {
    logger.error(`Telegram getMe failed: ${err.message}`);
  }
  return cachedUsername;
}

// State falls back to process memory without Redis, so only the bot token is required
export const telegramLoginEnabled = () => Boolean(settings.TELEGRAM_BOT_TOKEN);

export async function startLogin() {
  const username = await botUsername();
  if (!username) return null;
  const nonce = crypto.randomBytes(24).toString("base64url");
  const code = String(crypto.randomInt(10000)).padStart(4, "0");
  await kv.setex(key(nonce), LOGIN_TTL, `pending:${code}`);
  return { nonce, code, url: `https://t.me/${username}?start=${START_PREFIX}${nonce}`, expires_in: LOGIN_TTL };
}

/** 'pending:<code>', 'user:<id>', 'not_registered', or null when expired. */
export const readStatus = (nonce) => kv.get(key(nonce));
export const consume = (nonce) => kv.del(key(nonce));

/** Remember which login this chat is confirming. Returns the confirmation code. */
export async function bindChat(chatId, nonce) {
  const state = await readStatus(nonce);
  if (!state || !state.startsWith("pending:")) return null;
  await kv.setex(chatKey(chatId), LOGIN_TTL, nonce);
  return state.split(":")[1];
}

export const pendingNonceForChat = (chatId) => kv.get(chatKey(chatId));

/** Mark the login done for userId (or not_registered). False if it expired meanwhile. */
export async function complete(chatId, nonce, userId) {
  await kv.del(chatKey(chatId));
  const state = await readStatus(nonce);
  if (!state || !state.startsWith("pending:")) return false;
  await kv.setex(key(nonce), LOGIN_TTL, userId ? `user:${userId}` : "not_registered");
  return true;
}
