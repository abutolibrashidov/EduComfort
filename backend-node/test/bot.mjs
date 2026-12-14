/**
 * End-to-end check of the Telegram bot against a fake Telegram API — no real bot or token needed:
 *   npm run test:bot              (both ways the bot can run)
 *   node test/bot.mjs polling     (your own computer)
 *   node test/bot.mjs webhook     (server with a public address, e.g. Railway)
 * Starts test/fake-telegram.mjs and this API on a throwaway SQLite database, then plays a parent,
 * a teacher, a center admin, a bot admin and a website sign-in, and checks every reply.
 * Ports: BOT_TEST_TG_PORT (default 9911), BOT_TEST_API_PORT (default 8011).
 * Database: a throwaway SQLite file, or BOT_TEST_DATABASE_URL (e.g. a local Postgres) to test like production.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(here, "..");
const MODE = process.argv[2] === "webhook" ? "webhook" : "polling";
const TG_PORT = Number(process.env.BOT_TEST_TG_PORT || 9911);
const API_PORT = Number(process.env.BOT_TEST_API_PORT || 8011);
const TOKEN = "12345:FAKE_TOKEN";
const TG = `http://127.0.0.1:${TG_PORT}`;
const API = `http://127.0.0.1:${API_PORT}`;
const DB_FILE = path.join(os.tmpdir(), `educomfort-bot-test-${MODE}.db`);
const DB_URL = process.env.BOT_TEST_DATABASE_URL || `sqlite:///${DB_FILE}`;
const ADMIN_TG = 6148632963;
const PARENT_TG = 555001;
const STRANGER_TG = 555002;
const OWNER_TG = 555003;

let passed = 0;
const failures = [];
const ok = (cond, label) => (cond ? (passed += 1) : failures.push(label));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (v, n = 160) => JSON.stringify(v ?? null).slice(0, n);

for (const f of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) fs.rmSync(f, { force: true });

const fake = spawn(process.execPath, [path.join(here, "fake-telegram.mjs"), String(TG_PORT), TOKEN], { stdio: "ignore" });
const serverLog = [];
const api = spawn(process.execPath, ["src/server.js"], {
  cwd: BACKEND,
  stdio: ["ignore", "pipe", "pipe"],
  env: {
    ...process.env,
    PORT: String(API_PORT),
    DATABASE_URL: DB_URL,
    SECRET_KEY: "bot-test-secret-key-0123456789-abcdefghijklmnopqrstuvwxyz",
    ENVIRONMENT: "development",
    NODE_ENV: "test",
    DISABLE_JOBS: "1",
    REDIS_URL: "",
    TELEGRAM_BOT_TOKEN: TOKEN,
    TELEGRAM_BOT_USERNAME: "",
    TELEGRAM_WEBHOOK_SECRET: "",
    TELEGRAM_API_BASE: TG,
    TELEGRAM_ADMIN_IDS: String(ADMIN_TG),
    TELEGRAM_POLLING: MODE === "polling" ? "auto" : "0",
    TELEGRAM_WEBHOOK_URL: MODE === "webhook" ? "https://api.example.test" : "",
    RAILWAY_PUBLIC_DOMAIN: "",
    SUPER_ADMIN_EMAIL: "",
    SUPER_ADMIN_PHONE: "",
    SUPER_ADMIN_PASSWORD: "",
  },
});
api.stdout.on("data", (d) => serverLog.push(String(d)));
api.stderr.on("data", (d) => serverLog.push(String(d)));

async function json(method, url, { token, body, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined) h["Content-Type"] = "application/json";
  const res = await fetch(url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

const calls = async () => (await json("GET", `${TG}/_calls`)).data;
let webhookSecret = null;

/** Hand an update to the bot the way this mode receives it, wait until it stops talking, return what it called. */
async function deliver(update, { settle = 700 } = {}) {
  const before = (await calls()).length;
  if (MODE === "polling") {
    await json("POST", `${TG}/_push`, { body: update });
  } else {
    const r = await json("POST", `${API}/telegram/webhook`, { body: { update_id: Date.now(), ...update }, headers: { "X-Telegram-Bot-Api-Secret-Token": webhookSecret } });
    ok(r.status === 200, `webhook answered ${r.status}`);
  }
  let last = before;
  let quietSince = Date.now();
  const started = Date.now();
  while (Date.now() - started < 10_000) {
    await sleep(120);
    const n = (await calls()).length;
    if (n !== last) {
      last = n;
      quietSince = Date.now();
    } else if (n > before && Date.now() - quietSince > settle) break;
    else if (n === before && Date.now() - started > 3000) break;
  }
  return (await calls()).slice(before);
}

/** What the bot says by itself after `action` (attendance, payments...). */
async function after(action, wait = 1500) {
  const before = (await calls()).length;
  const result = await action();
  await sleep(wait);
  return { result, fresh: (await calls()).slice(before) };
}

const sent = (fresh, chatId) => fresh.filter((c) => c.method === "sendMessage" && String(c.payload.chat_id) === String(chatId));
const texts = (msgs) => msgs.map((m) => m.payload.text).join("\n---\n");
const refused = (fresh) => fresh.filter((c) => c.error);

let mid = 1;
const from = (id) => ({ id, is_bot: false, first_name: `User${id}`, language_code: "uz" });
const msg = (id, extra) => ({ message: { message_id: mid++, from: from(id), chat: { id, type: "private", first_name: `User${id}` }, date: Math.floor(Date.now() / 1000), ...extra } });
const text = (id, t) => msg(id, { text: t, ...(t.startsWith("/") ? { entities: [{ type: "bot_command", offset: 0, length: t.split(" ")[0].length }] } : {}) });
const contact = (id, phone, userId = id) => msg(id, { contact: { phone_number: phone, first_name: "Ota", user_id: userId } });
const photo = (id, fileId) =>
  msg(id, { photo: [{ file_id: `${fileId}_s`, file_unique_id: `${fileId}_us`, file_size: 900, width: 90, height: 90 }, { file_id: fileId, file_unique_id: `${fileId}_u`, file_size: 50_000, width: 800, height: 1200 }] });
const callback = (id, data) => ({ callback_query: { id: `cb${mid++}`, from: from(id), chat_instance: "1", data, message: { message_id: 1, date: 0, chat: { id, type: "private" } } } });

try {
  // ── start-up ──
  let healthy = false;
  for (let i = 0; i < 60 && !healthy; i++) {
    await sleep(500);
    healthy = (await json("GET", `${API}/health`).catch(() => ({ status: 0 }))).status === 200;
  }
  if (!healthy) throw new Error("API did not start:\n" + serverLog.join(""));
  await sleep(1500);
  const startup = await calls();
  if (MODE === "polling") {
    ok(serverLog.join("").includes("is ready (polling"), "start: log says the bot is ready (polling)");
  } else {
    const hook = startup.find((c) => c.method === "setWebhook");
    ok(hook?.payload.url === "https://api.example.test/telegram/webhook", `start: webhook registered (${short(hook?.payload)})`);
    webhookSecret = hook?.payload.secret_token;
    ok(Boolean(webhookSecret), "start: webhook secret set");
    ok(serverLog.join("").includes("is ready"), "start: log says the bot is ready");
    const wrong = await json("POST", `${API}/telegram/webhook`, { body: text(PARENT_TG, "/start"), headers: { "X-Telegram-Bot-Api-Secret-Token": "wrong" } });
    ok(wrong.status === 403, `webhook: a wrong secret is refused (${wrong.status})`);
  }
  ok(startup.some((c) => c.method === "setMyCommands"), "start: /start command registered");

  // ── a learning center with a card, a teacher, a group and students whose parent phone is known ──
  const rnd = () => String(Math.floor(Math.random() * 9e6) + 1e6);
  const ownerPhone = `+99890${rnd()}`;
  const reg = await json("POST", `${API}/auth/register`, {
    body: { full_name: "Bot Owner", phone_number: ownerPhone, password: "secret1234", role: "super_admin", institution_name: "Bot Test Markaz", institution_type: "CENTER" },
  });
  const A = reg.data?.access_token;
  if (!A) throw new Error(`could not register a test center: ${reg.status} ${short(reg.data, 300)}`);
  const card = await json("PUT", `${API}/institutions/current`, {
    token: A,
    body: { payment_card_number: "8600 1234 5678 9012", payment_card_holder: "Test Owner", contact_phone: "+998711234567", address: "Toshkent" },
  });
  ok(card.status === 200, `center card saved (${card.status} ${short(card.data)})`);
  const teacher = (await json("POST", `${API}/admin/users`, { token: A, body: { first_name: "Ustoz", last_name: "Aliyev", phone_number: `+99891${rnd()}`, role: "teacher" } })).data;
  const group = (await json("POST", `${API}/admin/groups`, { token: A, body: { name: "Ingliz tili B1", teacher_id: teacher?.id, monthly_fee: 400000, days_of_week: "Mon,Wed,Fri", start_time: "14:00" } })).data;
  ok(group?.id, `group created (${short(group)})`);
  const parentPhone = `+99893${rnd()}`;
  const S = (
    await json("POST", `${API}/admin/users`, {
      token: A,
      body: { first_name: "Ali", last_name: "Valiyev", phone_number: `+99894${rnd()}`, role: "student", parent_phone_number: parentPhone, parent_name: "Vali", group_ids: [group?.id] },
    })
  ).data;
  ok(S?.id, `student created (${short(S)})`);
  // a brother/sister with the same parent number written differently
  const sibling = (
    await json("POST", `${API}/admin/users`, {
      token: A,
      body: { first_name: "Zarina", last_name: "Valiyeva", phone_number: `+99895${rnd()}`, role: "student", parent_phone_number: parentPhone.replace("+998", "") },
    })
  ).data;

  const info = await json("GET", `${API}/telegram/info`, { token: A });
  ok(info.data?.enabled === true && info.data?.username === "educomfort_test_bot", `/telegram/info: ${short(info.data)}`);
  const cfg = await json("GET", `${API}/auth/telegram/config`);
  ok(cfg.data?.enabled === true, `/auth/telegram/config: ${short(cfg.data)}`);
  const link = await json("GET", `${API}/telegram/students/${S.id}/link`, { token: A });
  ok(/^https:\/\/t\.me\/educomfort_test_bot\?start=st_\d+_[\w-]{12}$/.test(link.data?.url || ""), `student's parent link: ${short(link.data)}`);
  const startParam = new URL(link.data.url).searchParams.get("start");

  // ── the parent opens the link and shares their number ──
  let r = await deliver(text(PARENT_TG, `/start ${startParam}`));
  let m = sent(r, PARENT_TG);
  ok(m.length === 1 && m[0].payload.reply_markup?.keyboard?.[0]?.[0]?.request_contact, `link: asks for the phone (${texts(m).slice(0, 120)})`);
  ok(/Bot Test Markaz/.test(texts(m)), "link: names the center");

  r = await deliver(contact(PARENT_TG, parentPhone, 999));
  ok(/o'z raqamingizni/.test(texts(sent(r, PARENT_TG))), "someone else's contact is refused");
  r = await deliver(contact(PARENT_TG, "+998900000001"));
  ok(/Raqam mos kelmadi/.test(texts(sent(r, PARENT_TG))), "a different number is refused");

  r = await deliver(contact(PARENT_TG, parentPhone.replace("+", "")));
  m = sent(r, PARENT_TG);
  ok(m.length === 1 && /Tasdiqlandi/.test(texts(m)), `linked (${texts(m).slice(0, 100)})`);
  ok(/Ali Valiyev/.test(texts(m)) && /Zarina Valiyeva/.test(texts(m)), "linked: both children (same parent number)");
  const menu = m[0]?.payload.reply_markup?.keyboard?.map((row) => row.map((b) => b.text));
  ok(menu?.length === 3 && menu.every((row) => row.length === 2), `menu: 3 rows of 2 (${short(menu)})`);
  ok((await json("GET", `${API}/telegram/students/${S.id}/link`, { token: A })).data?.linked === true, "admin site shows the student as linked");

  // ── menu ──
  r = await deliver(text(PARENT_TG, "👦 Farzandim"));
  m = sent(r, PARENT_TG);
  ok(m.length === 2 && /Ingliz tili B1/.test(texts(m)) && /Ustoz Aliyev/.test(texts(m)), `child info (${texts(m).slice(0, 160)})`);
  r = await deliver(text(PARENT_TG, "📅 Davomat"));
  m = sent(r, PARENT_TG);
  ok(m.length === 1 && m[0].payload.reply_markup?.inline_keyboard, "attendance: asks which child");
  r = await deliver(callback(PARENT_TG, `att:${S.id}`));
  ok(/davomat/.test(texts(sent(r, PARENT_TG))) && r.some((c) => c.method === "answerCallbackQuery"), "attendance shown, button answered");

  // ── attendance marked by the admin, then changed by the teacher → the parent hears both ──
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
  let a = await after(() => json("POST", `${API}/attendance`, { token: A, body: { student_id: S.id, group_id: group.id, date: today, status: "absent" } }));
  ok(a.result.status === 201, `attendance saved (${a.result.status} ${short(a.result.data)})`);
  ok(/darsga kelmadi/.test(texts(sent(a.fresh, PARENT_TG))), `attendance message: ${texts(sent(a.fresh, PARENT_TG))}`);
  const T = (await json("POST", `${API}/auth/login-code`, { body: { code: teacher?.access_code } })).data?.access_token;
  ok(T, "teacher signs in with the code");
  a = await after(() => json("POST", `${API}/teacher/attendance`, { token: T, body: { group_id: group.id, date: today, records: [{ student_id: S.id, status: "late" }] } }));
  ok(a.result.status === 200, `teacher saves the register (${a.result.status} ${short(a.result.data)})`);
  ok(/kechikib keldi/.test(texts(sent(a.fresh, PARENT_TG))), `changed mark message: ${texts(sent(a.fresh, PARENT_TG))}`);
  a = await after(() => json("POST", `${API}/teacher/attendance`, { token: T, body: { group_id: group.id, date: today, records: [{ student_id: S.id, status: "late" }] } }));
  ok(!sent(a.fresh, PARENT_TG).length, "saving the same register again sends nothing");

  // ── the admin presses "To'lov qilishingiz zarur" → name, amount and the card button ──
  a = await after(() => json("POST", `${API}/telegram/students/${S.id}/payment-request`, { token: A }), 800);
  ok(a.result.data?.sent === true, `payment request sent (${a.result.status} ${short(a.result.data)})`);
  m = sent(a.fresh, PARENT_TG);
  ok(m.length === 1 && /To'lov qilishingiz zarur/.test(texts(m)) && /Ali Valiyev/.test(texts(m)) && /400 000 so'm/.test(texts(m)), `payment request text (${texts(m).slice(0, 200)})`);
  ok(m[0]?.payload.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === `card:${S.id}`, "payment request has the card button");
  ok(m[0]?.payload.reply_markup?.inline_keyboard?.[0]?.[1]?.callback_data === `cash:${S.id}`, "payment request has the cash button");
  r = await deliver(callback(PARENT_TG, `cash:${S.id}`));
  ok(/Naqd to'lov/.test(texts(sent(r, PARENT_TG))) && /Toshkent/.test(texts(sent(r, PARENT_TG))), `cash: pay at the center (${texts(sent(r, PARENT_TG)).slice(0, 160)})`);
  const stranger = (await json("POST", `${API}/admin/users`, { token: A, body: { first_name: "Yolg'iz", phone_number: `+99897${rnd()}`, role: "student" } })).data;
  const notLinked = await json("POST", `${API}/telegram/students/${stranger?.id}/payment-request`, { token: A });
  ok(notLinked.status === 400, `payment request to a parent without the bot is refused (${notLinked.status})`);

  // ── paying by card with a receipt photo ──
  r = await deliver(callback(PARENT_TG, `pay:${S.id}`));
  m = sent(r, PARENT_TG);
  ok(m[0]?.payload.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data === `card:${S.id}`, `payment screen (${texts(m).slice(0, 120)})`);
  r = await deliver(callback(PARENT_TG, `card:${S.id}`));
  ok(/8600 1234 5678 9012/.test(texts(sent(r, PARENT_TG))), "card number shown");
  r = await deliver(photo(PARENT_TG, "RECEIPT1"));
  ok(/Chek qabul qilindi/.test(texts(sent(r, PARENT_TG))), "receipt accepted");
  r = await deliver(photo(PARENT_TG, "RECEIPT1"));
  ok(/allaqachon/.test(texts(sent(r, PARENT_TG))), "the same receipt twice counts once");

  const pending = await json("GET", `${API}/receipts?status=pending`, { token: A });
  ok(pending.data?.length === 1 && pending.data[0].student_id === S.id, `receipt waits in the admin panel (${short(pending.data)})`);
  const rc = await json("GET", `${API}/receipts/pending-count`, { token: A });
  ok(rc.data?.count === 1, "pending receipt count");
  const img = await fetch(`${API}/receipts/${pending.data?.[0]?.id}/file`, { headers: { Authorization: `Bearer ${A}` } });
  ok(img.status === 200 && (await img.arrayBuffer()).byteLength > 0, `receipt image opens in the admin panel (${img.status})`);
  a = await after(() => json("POST", `${API}/receipts/${pending.data?.[0]?.id}/approve`, { token: A, body: { amount: 400000 } }));
  ok(a.result.data?.status === "approved", `receipt approved (${short(a.result.data)})`);
  ok(/Oylik to'lov to'landi/.test(texts(sent(a.fresh, PARENT_TG))), "parent told the payment is confirmed");

  a = await after(() => json("POST", `${API}/payments/`, { token: A, body: { student_id: sibling?.id, amount: 350000, payment_method: "cash", payment_date: today } }));
  ok([200, 201].includes(a.result.status), `cash payment saved (${a.result.status})`);
  ok(/To'lov qabul qilindi/.test(texts(sent(a.fresh, PARENT_TG))), "parent thanked for a cash payment");

  for (const [button, re] of [
    ["🧾 To'lovlarim", /To'lovlar tarixi/],
    ["🏫 Markaz", /Bot Test Markaz/],
    ["❓ Yordam", /Yordam/],
    ["salom", /menyudan tanlang/],
  ]) {
    r = await deliver(text(PARENT_TG, button));
    ok(re.test(texts(sent(r, PARENT_TG))), `${button}: ${texts(sent(r, PARENT_TG)).slice(0, 80)}`);
  }
  r = await deliver(text(PARENT_TG, "/start"));
  ok(/Ulangan/.test(texts(sent(r, PARENT_TG))), "/start again lists the linked children");

  // ── someone with no child here ──
  r = await deliver(text(STRANGER_TG, "/start"));
  ok(/ota-onalar boti/.test(texts(sent(r, STRANGER_TG))), "a stranger gets the welcome");
  r = await deliver(contact(STRANGER_TG, "+998977777777"));
  ok(/O'quvchi topilmadi/.test(texts(sent(r, STRANGER_TG))), "an unknown number finds no student");
  r = await deliver(text(STRANGER_TG, "📊 Statistika"));
  ok(!/statistikasi/.test(texts(sent(r, STRANGER_TG))), "statistics are only for bot admins");
  r = await deliver(text(STRANGER_TG, "/addadmin 123456789"));
  ok(!/qo'shildi/.test(texts(sent(r, STRANGER_TG))), "only bot admins can add admins");

  // ── bot admin ──
  r = await deliver(text(ADMIN_TG, "/start"));
  m = sent(r, ADMIN_TG);
  ok(m.length === 2 && m[1].payload.reply_markup?.keyboard?.length === 4, `admin /start shows the admin row (${m.length} messages)`);
  r = await deliver(text(ADMIN_TG, "📊 Statistika"));
  ok(/Ulangan ota-onalar: <b>1<\/b>/.test(texts(sent(r, ADMIN_TG))), `statistics (${texts(sent(r, ADMIN_TG)).slice(0, 120)})`);
  r = await deliver(text(ADMIN_TG, "🧪 Sinov xabarlari"), { settle: 1200 });
  ok(sent(r, ADMIN_TG).length === 9, `test messages (${sent(r, ADMIN_TG).length})`);
  r = await deliver(text(ADMIN_TG, "/addadmin 777777777"));
  ok(/admin qilib qo'shildi/.test(texts(sent(r, ADMIN_TG))), "/addadmin");
  r = await deliver(text(ADMIN_TG, "/admins"));
  ok(/777777777/.test(texts(sent(r, ADMIN_TG))), "/admins");
  r = await deliver(text(ADMIN_TG, "/deladmin 777777777"));
  ok(/adminlikdan olindi/.test(texts(sent(r, ADMIN_TG))), "/deladmin");
  r = await deliver(text(ADMIN_TG, "/myid"));
  ok(texts(sent(r, ADMIN_TG)).includes(String(ADMIN_TG)), "/myid");

  // ── website sign-in through the bot ──
  const login = await json("POST", `${API}/auth/telegram/start`);
  ok(login.data?.nonce && /t\.me\/educomfort_test_bot\?start=login_/.test(login.data?.url || ""), `site sign-in starts (${login.status} ${short(login.data)})`);
  r = await deliver(text(OWNER_TG, `/start login_${login.data?.nonce}`));
  ok(texts(sent(r, OWNER_TG)).includes(login.data?.code), "site sign-in: the bot shows the code");
  r = await deliver(contact(OWNER_TG, ownerPhone.replace("+", "")));
  ok(/Xush kelibsiz/.test(texts(sent(r, OWNER_TG))), `site sign-in confirmed (${texts(sent(r, OWNER_TG)).slice(0, 80)})`);
  const st = await json("GET", `${API}/auth/telegram/status/${login.data?.nonce}`);
  ok(st.data?.status === "ok" && st.data?.access_token, `site sign-in: the page gets its token (${short(st.data, 60)})`);

  // ── nothing the bot sent was refused by Telegram ──
  const bad = refused(await calls()).filter((c) => c.method !== "getUpdates");
  ok(!bad.length, `Telegram refused ${bad.length} call(s): ${bad.map((c) => `${c.method}: ${c.error}`).join("; ")}`);
} catch (err) {
  failures.push(`crashed: ${err.stack || err.message}`);
} finally {
  api.kill();
  fake.kill();
  await sleep(300);
  for (const f of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) fs.rmSync(f, { force: true });
  const log = serverLog.join("");
  const problems = log.split("\n").filter((l) => /\| (ERROR|WARN)/.test(l) && !/Schema:|ESKIZ|SMS/.test(l));
  console.log(`\nTelegram bot (${MODE}): ${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log("  ✗ " + f);
  if (problems.length) console.log("\nServer log warnings:\n" + problems.slice(0, 30).join("\n"));
  if (process.env.SHOW_LOG) console.log(log);
  process.exit(failures.length ? 1 : 0);
}
