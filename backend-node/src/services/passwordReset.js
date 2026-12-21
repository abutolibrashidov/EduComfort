/**
 * Password reset for institution leaders (the people who create everyone else's accounts).
 *
 *  - Telegram: the leader opens t.me/<bot>?start=reset and shares their own contact. When the
 *    Telegram-verified number belongs to an active leader account, the bot sends a one-time link
 *    (/reset-password?rt=<token>): valid 15 minutes, single use, stored only as a SHA-256 hash.
 *  - Fallback: "Telegram is not working" leaves a request for the platform owner, who checks the
 *    person and issues a temporary password from the owner panel.
 * Neither path tells the asker whether a number is registered. Tokens and passwords never reach the logs.
 */
import crypto from "node:crypto";
import { db, hydrate, insert, update, where } from "../db/index.js";
import { settings } from "../config.js";
import { hashPassword, randomToken, sha256 } from "../lib/security.js";
import { kv } from "../lib/kv.js";
import { Role } from "../lib/roles.js";
import { whereLogin } from "./users.js";
import { revokeAllForUser } from "./authSessions.js";

export const RESET_TTL_MINUTES = 15;
export const START_PARAM = "reset";
export const MIN_PASSWORD = 8;

// Roles that run an institution; everyone else is reset by them
export const LEADER_ROLES = [Role.SUPER_ADMIN, Role.SCHOOL_OWNER, Role.ADMIN, Role.INSTITUTION_ADMIN, Role.SCHOOL_PRINCIPAL];

/** The active leader account for a phone number, or null. */
export async function findLeaderByPhone(phone) {
  return whereLogin(db("users"), phone)
    .whereIn("role", LEADER_ROLES)
    .whereNotNull("institution_id")
    .where(where("users", { is_active: true }))
    .first("id", "first_name", "institution_id", "role");
}

/** A fresh single-use link for `user`; older unused links of that user stop working. */
export async function createResetLink(user, channel) {
  const raw = randomToken(32);
  await db("password_reset_tokens").where({ user_id: user.id }).whereNull("used_at").update({ used_at: new Date() });
  await insert("password_reset_tokens", {
    user_id: user.id,
    token_hash: sha256(raw),
    channel,
    expires_at: new Date(Date.now() + RESET_TTL_MINUTES * 60_000),
  });
  return `${settings.FRONTEND_URL}/reset-password?rt=${raw}`;
}

/** The token row when the link is still usable, else null. */
export async function findUsableToken(raw) {
  if (!raw || typeof raw !== "string" || raw.length > 200) return null;
  // hydrate reads stored times as UTC (SQLite keeps them as plain text)
  const row = hydrate("password_reset_tokens", await db("password_reset_tokens").where("token_hash", sha256(raw)).first());
  if (!row || row.used_at || new Date(row.expires_at) <= new Date()) return null;
  return row;
}

/**
 * Set a new password with a link token. The token is spent first (an atomic update that only
 * succeeds once), so two quick submissions cannot both use it. Returns the user id or null.
 */
export async function resetWithToken(raw, newPassword) {
  const row = await findUsableToken(raw);
  if (!row) return null;
  const spent = await db("password_reset_tokens").where({ id: row.id }).whereNull("used_at").update({ used_at: new Date() });
  if (!spent) return null;
  await update("users", { id: row.user_id }, { password_hash: hashPassword(newPassword) });
  await revokeAllForUser(row.user_id);
  return row.user_id;
}

/** A readable temporary password, e.g. "Kx7m-Q2pd-9Lzt". */
export function temporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const pick = () => Array.from({ length: 4 }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
  return `${pick()}-${pick()}-${pick()}`;
}

/** Telegram: at most 3 links per chat per hour, so the bot cannot be used to spam. */
export async function allowTelegramLink(chatId) {
  return (await kv.incr(`pwreset_tg:${chatId}`, 3600)) <= 3;
}

// ───────────────────────── bot conversation state ─────────────────────────

const chatKey = (chatId) => `pwreset_chat:${chatId}`;
export const markResetChat = (chatId) => kv.setex(chatKey(chatId), 600, "1");
export const isResetChat = async (chatId) => Boolean(await kv.get(chatKey(chatId)));
export const clearResetChat = (chatId) => kv.del(chatKey(chatId));

// ───────────────────────── sign-in throttling ─────────────────────────
// Per account, on top of the per-IP limits: student passwords are short and numeric.

const LOCK_AFTER = 10;
const LOCK_SECONDS = 15 * 60;
const failKey = (login) => `login_fail:${String(login).trim().toLowerCase().replace(/[\s()-]/g, "")}`;

export async function loginLocked(login) {
  return (parseInt((await kv.get(failKey(login))) || "0", 10) || 0) >= LOCK_AFTER;
}
export const noteLoginFailure = (login) => kv.incr(failKey(login), LOCK_SECONDS);
export const clearLoginFailures = (login) => kv.del(failKey(login));
