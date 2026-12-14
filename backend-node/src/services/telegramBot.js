/**
 * Telegram Bot API client for the EduComfort parent bot.
 *
 * Only TELEGRAM_BOT_TOKEN is required: the bot username comes from getMe, the webhook secret is
 * derived from SECRET_KEY when TELEGRAM_WEBHOOK_SECRET is empty, and on Railway the webhook URL is
 * the service's public domain, so the bot connects itself on start (startBot).
 * Every call is best-effort: it logs and returns null instead of throwing.
 */
import crypto from "node:crypto";
import { settings } from "../config.js";
import { db } from "../db/index.js";
import { logger } from "../lib/logger.js";

export const botEnabled = () => Boolean(settings.TELEGRAM_BOT_TOKEN);

const apiUrl = (method) => `${settings.TELEGRAM_API_BASE.replace(/\/+$/, "")}/bot${settings.TELEGRAM_BOT_TOKEN}/${method}`;

/**
 * POST a Bot API method and return Telegram's whole answer: { ok: true, result } or
 * { ok: false, error_code, description }. Never throws; for callers that act on the error.
 */
export async function tgCall(method, payload = {}, { timeoutMs = 15_000 } = {}) {
  if (!botEnabled()) return { ok: false, description: "TELEGRAM_BOT_TOKEN is not set" };
  try {
    const res = await fetch(apiUrl(method), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await res.json().catch(() => null);
    if (!data) return { ok: false, error_code: res.status, description: `HTTP ${res.status}` };
    return data;
  } catch (err) {
    return { ok: false, network: true, description: err.message };
  }
}

/** POST a Bot API method; the `result` field, or null on any failure. */
export async function tg(method, payload = {}, opts = {}) {
  const data = await tgCall(method, payload, opts);
  if (data.ok) return data.result;
  if (!botEnabled()) return null;
  if (data.network) logger.error(`Telegram ${method} error: ${data.description}`);
  else logger.warn(`Telegram ${method} failed: ${data.description}`);
  return null;
}

// ───────────────────────── sending (queued) ─────────────────────────
// Telegram allows ~30 messages per second overall; a whole group's attendance goes out
// through one queue a few dozen milliseconds apart instead of all at once.
let chain = Promise.resolve();
const SPACING_MS = 40;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function enqueue(job) {
  const run = chain.then(job).catch((err) => {
    logger.error(`Telegram queue: ${err.message}`);
    return null;
  });
  chain = run.then(() => pause(SPACING_MS));
  return run;
}

/** sendMessage with HTML formatting. Resolves to the sent message or null. */
export const sendMessage = (chatId, text, extra = {}) =>
  chatId ? enqueue(() => tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra })) : Promise.resolve(null);

export const sendPhoto = (chatId, photo, extra = {}) =>
  chatId ? enqueue(() => tg("sendPhoto", { chat_id: chatId, photo, parse_mode: "HTML", ...extra })) : Promise.resolve(null);

export const answerCallback = (callbackQueryId, text) =>
  tg("answerCallbackQuery", { callback_query_id: callbackQueryId, ...(text ? { text } : {}) });

/** Text that is safe inside parse_mode=HTML. */
export const esc = (value) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Download a file the user sent: { buffer, path } or null. */
export async function downloadFile(fileId) {
  const file = await tg("getFile", { file_id: fileId });
  if (!file?.file_path) return null;
  try {
    const url = `${settings.TELEGRAM_API_BASE.replace(/\/+$/, "")}/file/bot${settings.TELEGRAM_BOT_TOKEN}/${file.file_path}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { buffer: Buffer.from(await res.arrayBuffer()), path: file.file_path };
  } catch (err) {
    logger.error(`Telegram file download failed: ${err.message}`);
    return null;
  }
}

// ───────────────────────── identity ─────────────────────────

let cachedUsername = null;

export async function botUsername() {
  if (settings.TELEGRAM_BOT_USERNAME) return settings.TELEGRAM_BOT_USERNAME.replace(/^@/, "");
  if (!cachedUsername && botEnabled()) cachedUsername = (await tg("getMe"))?.username || null;
  return cachedUsername;
}

/** Signed /start parameter for one student, so links can't be guessed by counting ids. */
const linkSig = (id) => crypto.createHmac("sha256", `tg-student:${settings.SECRET_KEY || "educomfort"}`).update(String(id)).digest("base64url").slice(0, 12);

export const studentStartParam = (id) => `st_${id}_${linkSig(id)}`;

/** Student id from a /start parameter made by studentStartParam, or null. */
export function parseStudentParam(param) {
  const m = /^st_(\d+)_([\w-]{12})$/.exec(String(param || ""));
  if (!m) return null;
  const a = Buffer.from(m[2]);
  const b = Buffer.from(linkSig(m[1]));
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? Number(m[1]) : null;
}

/** t.me link that opens the bot for one student's parent. */
export async function studentLink(studentId) {
  const username = await botUsername();
  return username ? `https://t.me/${username}?start=${studentStartParam(studentId)}` : null;
}

/** Telegram accepts only these characters in a webhook secret token. */
const SECRET_TOKEN_RE = /^[A-Za-z0-9_-]{1,256}$/;
let warnedSecret = false;

/** Secret Telegram sends back with every update (X-Telegram-Bot-Api-Secret-Token). */
export function webhookSecret() {
  const own = settings.TELEGRAM_WEBHOOK_SECRET;
  if (own && SECRET_TOKEN_RE.test(own)) return own;
  // An unusable secret would make setWebhook fail and leave the bot deaf
  if (own && !warnedSecret) {
    warnedSecret = true;
    logger.warn("TELEGRAM_WEBHOOK_SECRET may only contain A-Z, a-z, 0-9, _ and - (Telegram's rule), so it is ignored; the secret derived from SECRET_KEY is used instead");
  }
  if (!settings.SECRET_KEY) return null;
  return crypto.createHash("sha256").update(`telegram-webhook:${settings.SECRET_KEY}`).digest("hex").slice(0, 48);
}

export const ALLOWED_UPDATES = ["message", "callback_query"];
// Only /start in the command list; admin commands stay hidden
const COMMANDS = [{ command: "start", description: "Bosh menyu" }];
const WEBHOOK_CHECK_MS = 90_000;

/** https base address of this API for the webhook (TELEGRAM_WEBHOOK_URL or Railway's domain), or null. */
export function webhookBase() {
  const base = String(settings.TELEGRAM_WEBHOOK_URL || "").trim().replace(/\/+$/, "");
  return /^https:\/\//i.test(base) ? base : null;
}

/**
 * Connect the bot on server start and say in the log exactly what happened, so a bot that
 * doesn't answer can be explained from the log alone:
 *   - no token / token refused           → OFF, with the reason
 *   - own computer (no public address)   → polling
 *   - server with a public https address → webhook, checked again a little later
 */
export async function startBot(handle) {
  if (!botEnabled()) {
    logger.warn(
      "Telegram bot is OFF: TELEGRAM_BOT_TOKEN is not set. The parent bot, attendance and payment messages " +
        "and Telegram sign-in stay off until it is added (backend-node/.env on your computer, Variables on Railway)."
    );
    return;
  }
  let me = await tgCall("getMe");
  // Telegram briefly unreachable while the server boots: try again before giving up
  for (let attempt = 1; !me.ok && me.network && attempt <= 5; attempt++) {
    logger.warn(`Telegram bot: could not reach Telegram (${me.description}), trying again in 30 s`);
    await pause(30_000);
    me = await tgCall("getMe");
  }
  if (!me.ok) {
    logger.error(
      me.network
        ? `Telegram bot: Telegram could not be reached (${me.description}), so the bot was not set up on this start; a webhook set earlier keeps working.`
        : `Telegram bot is OFF: Telegram did not accept TELEGRAM_BOT_TOKEN (${me.description}). ` +
            "Copy the token again from @BotFather (/mybots → the bot → API Token) without spaces or quotes."
    );
    return;
  }
  cachedUsername = me.result.username;
  if (pollingWanted()) return startPolling(handle, me.result);
  if (webhookBase()) return ensureWebhook(me.result);
  logger.error(
    `Telegram bot @${me.result.username} is NOT connected: this server has no public https address for Telegram to send updates to. ` +
      "On Railway: open the service → Settings → Networking → Generate Domain (or set TELEGRAM_WEBHOOK_URL=https://<api domain>)."
  );
}

/** Point the bot at <webhook base>/telegram/webhook. */
export async function ensureWebhook(me = null) {
  if (!botEnabled()) return false;
  const base = webhookBase();
  if (!base) {
    logger.info("Telegram bot: TELEGRAM_WEBHOOK_URL is not set, webhook not registered automatically");
    return false;
  }
  const url = `${base}/telegram/webhook`;
  // Set on every start: the secret can't be read back, so this keeps it in step with this server
  const set = await tgCall("setWebhook", { url, secret_token: webhookSecret(), allowed_updates: ALLOWED_UPDATES });
  if (!set.ok) {
    logger.error(`Telegram bot: setWebhook ${url} failed: ${set.description}`);
    return false;
  }
  logger.info(`Telegram bot: webhook set to ${url}`);
  await tg("setMyCommands", { commands: COMMANDS });
  const name = me?.username || (await botUsername());
  if (name) logger.info(`Telegram bot @${name} is ready`);
  // A little later, ask Telegram whether it could actually deliver updates to this address
  const since = Math.floor(Date.now() / 1000);
  setTimeout(() => checkWebhookDelivery(since).catch(() => {}), WEBHOOK_CHECK_MS).unref();
  return true;
}

async function checkWebhookDelivery(since) {
  const info = await tg("getWebhookInfo");
  if (!info) return;
  if (info.last_error_date && info.last_error_date >= since) {
    logger.error(
      `Telegram bot: Telegram cannot deliver updates to ${info.url}: ${info.last_error_message} ` +
        `(${info.pending_update_count || 0} waiting). Check that this address opens this API (it should answer /health).`
    );
  } else {
    logger.info(`Telegram bot: webhook OK (${info.pending_update_count || 0} update(s) waiting)`);
  }
}

// ───────────────────────── polling (local testing) ─────────────────────────
// Telegram can't reach localhost, so on your own computer the server asks for new updates
// itself (getUpdates). A bot can either have a webhook or be polled, not both: if the bot is
// already set up with a webhook (e.g. the live server on Railway), polling does not start,
// so testing locally never takes the live bot away. Use a separate test bot for that.

let polling = false;
const POLL_ON = ["1", "on", "true", "yes", "force"];
const POLL_OFF = ["0", "off", "false", "no"];

export function pollingWanted() {
  const mode = settings.TELEGRAM_POLLING;
  if (!botEnabled() || POLL_OFF.includes(mode)) return false;
  if (POLL_ON.includes(mode)) return true;
  return settings.ENVIRONMENT !== "production" && !webhookBase();
}

/** Long-poll Telegram and hand every update to `handle` (the same handler the webhook uses). */
export async function startPolling(handle, me = null) {
  if (polling || !pollingWanted()) return;
  if (!me) {
    const got = await tgCall("getMe");
    if (!got.ok) {
      logger.error(`Telegram bot: Telegram did not accept TELEGRAM_BOT_TOKEN (${got.description}), polling not started`);
      return;
    }
    me = got.result;
  }
  const info = await tg("getWebhookInfo");
  if (info?.url) {
    if (settings.TELEGRAM_POLLING !== "force") {
      logger.warn(
        `Telegram bot @${me.username} already works through a webhook (${info.url}), so it is not polled from here. ` +
          "To test on this computer, create a separate test bot in @BotFather and put its token here, or set TELEGRAM_POLLING=force."
      );
      return;
    }
    await tg("deleteWebhook", { drop_pending_updates: false });
  }
  polling = true;
  cachedUsername = me.username;
  await tg("setMyCommands", { commands: COMMANDS });
  logger.info(`Telegram bot @${me.username} is ready (polling, local mode)`);
  let offset = 0;
  let lastWarn = 0;
  while (polling) {
    const got = await tgCall("getUpdates", { offset, timeout: 25, allowed_updates: ALLOWED_UPDATES }, { timeoutMs: 35_000 });
    if (!got.ok) {
      if (!polling) break;
      // Someone set a webhook for this bot meanwhile (usually the live server): it is theirs now
      if (got.error_code === 409 && /webhook/i.test(got.description || "")) {
        logger.warn(`Telegram bot @${me.username}: a webhook was set for this bot elsewhere (the live server?), so this computer stops polling it. Use a separate test bot here.`);
        polling = false;
        break;
      }
      // Network hiccup, or another copy of the server is polling the same bot: retry, warn once a minute
      if (Date.now() - lastWarn > 60_000) {
        lastWarn = Date.now();
        logger.warn(`Telegram getUpdates failed: ${got.description}${got.error_code === 409 ? " (is another copy of the server running with this token?)" : ""}`);
      }
      await pause(3000);
      continue;
    }
    for (const update of got.result || []) {
      offset = update.update_id + 1;
      try {
        await handle(update);
      } catch (err) {
        logger.error(`Telegram update failed: ${err.message}`);
      }
    }
  }
}

export const stopPolling = () => {
  polling = false;
};

// ───────────────────────── bot admins ─────────────────────────
// TELEGRAM_ADMIN_IDS are permanent; ids added with /addadmin live in platform_settings.

const ADMINS_KEY = "telegram_bot_admins";
const envAdmins = () => String(settings.TELEGRAM_ADMIN_IDS || "").split(/[\s,]+/).filter((x) => /^\d+$/.test(x));

async function storedAdmins() {
  const row = await db("platform_settings").where("key", ADMINS_KEY).first();
  if (!row) return [];
  try {
    const value = typeof row.value === "string" ? JSON.parse(row.value) : row.value;
    return Array.isArray(value) ? value.map(String).filter((x) => /^\d+$/.test(x)) : [];
  } catch {
    return [];
  }
}

async function saveAdmins(ids) {
  const value = JSON.stringify([...new Set(ids)]);
  const updated = await db("platform_settings").where("key", ADMINS_KEY).update({ value });
  if (!updated) await db("platform_settings").insert({ key: ADMINS_KEY, value, description: "Telegram bot admins added with /addadmin" });
}

export async function listBotAdmins() {
  const permanent = envAdmins();
  const added = (await storedAdmins()).filter((id) => !permanent.includes(id));
  return { permanent, added };
}

export async function isBotAdmin(userId) {
  const id = String(userId || "");
  if (!id) return false;
  if (envAdmins().includes(id)) return true;
  return (await storedAdmins()).includes(id);
}

export async function addBotAdmin(userId) {
  const id = String(userId);
  if (envAdmins().includes(id)) return false;
  const current = await storedAdmins();
  if (current.includes(id)) return false;
  await saveAdmins([...current, id]);
  return true;
}

/** Remove an admin added in the bot (the permanent ones can't be removed from inside the bot). */
export async function removeBotAdmin(userId) {
  const id = String(userId);
  const current = await storedAdmins();
  if (!current.includes(id)) return false;
  await saveAdmins(current.filter((x) => x !== id));
  return true;
}
