/**
 * A stand-in for api.telegram.org, good enough to drive the EduComfort bot end to end
 * (used by test/bot.mjs; started as: node test/fake-telegram.mjs <port> <token>).
 * It validates what the server sends the way Telegram does (HTML entities, keyboards,
 * callback_data length...) so a message Telegram would reject fails here too.
 *
 *   /bot<token>/<method>        Bot API
 *   /file/bot<token>/<path>     file download
 *   POST /_push                 queue an update for getUpdates
 *   GET  /_calls                every Bot API call so far
 *   POST /_reset                forget calls
 */
import http from "node:http";

const PORT = Number(process.argv[2] || 9911);
const TOKEN = process.argv[3] || "12345:FAKE_TOKEN";
const BOT = { id: 12345, is_bot: true, first_name: "EduComfort Test", username: "educomfort_test_bot" };

const calls = [];
const queue = [];
let nextUpdateId = 1000;
let webhookUrl = "";
const waiters = [];

// ───────────── Telegram-like validation ─────────────
const ALLOWED_TAGS = new Set(["b", "strong", "i", "em", "u", "ins", "s", "strike", "del", "span", "tg-spoiler", "a", "code", "pre", "blockquote", "tg-emoji"]);

function checkHtml(text) {
  const stack = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "<") {
      const end = text.indexOf(">", i);
      if (end === -1) return `can't parse entities: unclosed start tag at byte offset ${i}`;
      const raw = text.slice(i + 1, end).trim();
      const closing = raw.startsWith("/");
      const name = (closing ? raw.slice(1) : raw).split(/[\s=]/)[0].toLowerCase();
      if (!ALLOWED_TAGS.has(name)) return `can't parse entities: Unsupported start tag "${name}" at byte offset ${i}`;
      if (closing) {
        const top = stack.pop();
        if (top !== name) return `can't parse entities: Can't find end tag corresponding to start tag "${top || name}"`;
      } else stack.push(name);
      i = end + 1;
      continue;
    }
    if (ch === "&") {
      const m = /^&(lt|gt|amp|quot|#\d+|#x[0-9a-f]+);/i.exec(text.slice(i));
      if (!m) {
        if (/^&[a-z#][a-z0-9]*/i.test(text.slice(i))) return `can't parse entities: Unsupported HTML entity at byte offset ${i}`;
        plain += "&";
        i += 1;
        continue;
      }
      plain += "x";
      i += m[0].length;
      continue;
    }
    plain += ch;
    i += 1;
  }
  if (stack.length) return `can't parse entities: Can't find end tag corresponding to start tag "${stack.pop()}"`;
  return { plainLength: [...plain].length };
}

function checkMarkup(markup) {
  if (!markup) return null;
  if (markup.inline_keyboard) {
    for (const row of markup.inline_keyboard) {
      if (!Array.isArray(row)) return "inline keyboard row must be an array";
      for (const b of row) {
        if (!b.text) return "inline keyboard button text is empty";
        const kinds = ["url", "callback_data", "web_app", "login_url", "switch_inline_query", "switch_inline_query_current_chat", "switch_inline_query_chosen_chat", "copy_text", "callback_game", "pay"].filter((k) => b[k] !== undefined);
        if (kinds.length !== 1) return `inline keyboard button must have exactly one action, got ${kinds.join(",") || "none"}`;
        if (b.callback_data !== undefined && (Buffer.byteLength(String(b.callback_data)) < 1 || Buffer.byteLength(String(b.callback_data)) > 64)) return "BUTTON_DATA_INVALID";
        if (b.copy_text && !(b.copy_text.text && b.copy_text.text.length <= 256)) return "copy_text must be 1-256 characters";
      }
    }
    return null;
  }
  if (markup.keyboard) {
    for (const row of markup.keyboard) for (const b of row) if (!(typeof b === "string" ? b : b.text)) return "keyboard button text is empty";
    if (markup.input_field_placeholder && [...markup.input_field_placeholder].length > 64) return "input_field_placeholder too long";
    return null;
  }
  if (markup.remove_keyboard || markup.force_reply) return null;
  return "unknown reply_markup";
}

// ───────────── Bot API ─────────────
let msgId = 1;
function botApi(method, p) {
  switch (method) {
    case "getMe":
      return BOT;
    case "getWebhookInfo":
      return { url: webhookUrl, has_custom_certificate: false, pending_update_count: 0 };
    case "setWebhook":
      if (!/^https:\/\//.test(p.url || "")) throw new Error("Bad Request: bad webhook: An HTTPS URL must be provided for webhook");
      if (p.secret_token && !/^[A-Za-z0-9_-]{1,256}$/.test(p.secret_token)) throw new Error("Bad Request: secret token contains unallowed characters");
      webhookUrl = p.url;
      return true;
    case "deleteWebhook":
      webhookUrl = "";
      return true;
    case "setMyCommands":
      return true;
    case "sendMessage": {
      if (!p.chat_id) throw new Error("Bad Request: chat_id is empty");
      if (!p.text) throw new Error("Bad Request: message text is empty");
      if (p.parse_mode === "HTML") {
        const r = checkHtml(p.text);
        if (typeof r === "string") throw new Error(`Bad Request: ${r}`);
        if (r.plainLength > 4096) throw new Error("Bad Request: message is too long");
      }
      const bad = checkMarkup(p.reply_markup);
      if (bad) throw new Error(`Bad Request: ${bad}`);
      return { message_id: msgId++, chat: { id: Number(p.chat_id), type: "private" }, date: Math.floor(Date.now() / 1000), text: p.text };
    }
    case "sendPhoto":
      return { message_id: msgId++, chat: { id: Number(p.chat_id), type: "private" } };
    case "answerCallbackQuery":
      if (!p.callback_query_id) throw new Error("Bad Request: query id is empty");
      return true;
    case "getFile":
      return { file_id: p.file_id, file_unique_id: `u_${p.file_id}`, file_size: 1234, file_path: `photos/${p.file_id}.jpg` };
    default:
      throw new Error(`Not Found: method ${method} is not handled by the fake`);
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
  });
}

function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}

function flushWaiters() {
  while (waiters.length) waiters.shift()();
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const raw = await readBody(req);
  if (url.pathname === "/_push") {
    const update = JSON.parse(raw);
    update.update_id = nextUpdateId++;
    queue.push(update);
    flushWaiters();
    return send(res, 200, { ok: true, update_id: update.update_id });
  }
  if (url.pathname === "/_calls") return send(res, 200, calls);
  if (url.pathname === "/_reset") {
    calls.length = 0;
    return send(res, 200, { ok: true });
  }
  if (url.pathname === "/_state") return send(res, 200, { webhookUrl, queued: queue.length });

  const fileMatch = /^\/file\/bot([^/]+)\/(.+)$/.exec(url.pathname);
  if (fileMatch) {
    if (fileMatch[1] !== TOKEN) return send(res, 401, { ok: false, error_code: 401, description: "Unauthorized" });
    res.writeHead(200, { "Content-Type": "image/jpeg" });
    return res.end(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]));
  }

  const m = /^\/bot([^/]+)\/(\w+)$/.exec(url.pathname);
  if (!m) return send(res, 404, { ok: false, error_code: 404, description: "Not Found" });
  if (m[1] !== TOKEN) return send(res, 401, { ok: false, error_code: 401, description: "Unauthorized" });
  const method = m[2];
  let payload = {};
  try {
    payload = raw ? JSON.parse(raw) : {};
  } catch {
    return send(res, 400, { ok: false, error_code: 400, description: "Bad Request: invalid JSON" });
  }

  if (method === "getUpdates") {
    if (webhookUrl) {
      calls.push({ method, payload, error: "Conflict" });
      return send(res, 409, { ok: false, error_code: 409, description: "Conflict: can't use getUpdates method while webhook is active; use deleteWebhook to delete the webhook first" });
    }
    const offset = Number(payload.offset || 0);
    if (offset) while (queue.length && queue[0].update_id < offset) queue.shift();
    const ready = () => queue.filter((u) => u.update_id >= offset);
    if (!ready().length) {
      // long poll, but short so tests run fast
      await new Promise((resolve) => {
        const t = setTimeout(resolve, Math.min(Number(payload.timeout || 0), 1) * 1000);
        waiters.push(() => {
          clearTimeout(t);
          resolve();
        });
      });
    }
    return send(res, 200, { ok: true, result: ready() });
  }

  try {
    const result = botApi(method, payload);
    calls.push({ method, payload, at: Date.now() });
    return send(res, 200, { ok: true, result });
  } catch (err) {
    calls.push({ method, payload, error: err.message, at: Date.now() });
    return send(res, 400, { ok: false, error_code: 400, description: err.message });
  }
});

server.listen(PORT, "127.0.0.1", () => console.log(`fake Telegram on ${PORT}`));
