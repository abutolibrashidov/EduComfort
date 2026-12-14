/**
 * The parent side of the Telegram bot.
 *
 *  - Linking: the parent opens the student's link (t.me/<bot>?start=st_<id>_<sig>) or just /start,
 *    shares their own number, and it is compared with the parent phone saved for the student.
 *  - Menu (two buttons per row): child, attendance, card payment, payment history, center, help.
 *  - Card payment: the center's card is shown, the parent pays in their bank app and sends the
 *    receipt photo here; it waits in the admin panel until the center approves or rejects it.
 *  - Bot admins (TELEGRAM_ADMIN_IDS + /addadmin) also get a statistics / test-messages row that
 *    nobody else sees; /addadmin, /deladmin and /admins are not in any menu or command list.
 */
import { db, findById, hydrateAll, insert } from "../db/index.js";
import { kv } from "../lib/kv.js";
import { logger } from "../lib/logger.js";
import { hhmm, localDate, weekdayOf } from "../lib/time.js";
import * as bot from "./telegramBot.js";
import { attendanceMessage, fullName, money, payButton, studentDue, studentGroups, uzDay } from "./parentNotify.js";

const { esc } = bot;

// ───────────────────────── phones ─────────────────────────

/** +998XXXXXXXXX from anything Telegram sends ("998901234567", "+998 90 ..."). */
export function normalizeTelegramPhone(phone) {
  if (!phone) return "";
  const clean = String(phone).replace(/[^\d+]/g, "");
  if (clean.startsWith("998") && clean.length === 12) return "+" + clean;
  if (clean.length === 9 && !clean.startsWith("+")) return "+998" + clean;
  return clean.startsWith("+") ? clean : "+" + clean;
}

const last9 = (p) => String(p || "").replace(/\D/g, "").slice(-9);

/** Same number whatever the formatting ("+998 90 123-45-67" = "901234567"). */
export const samePhone = (a, b) => {
  const x = last9(a);
  return x.length === 9 && x === last9(b);
};

// ───────────────────────── keyboards ─────────────────────────

export const BTN = {
  child: "👦 Farzandim",
  attendance: "📅 Davomat",
  pay: "💳 To'lov qilish",
  history: "🧾 To'lovlarim",
  center: "🏫 Markaz",
  help: "❓ Yordam",
  stats: "📊 Statistika",
  test: "🧪 Sinov xabarlari",
};

export const SHARE_KEYBOARD = {
  keyboard: [[{ text: "📱 Raqamni ulashish", request_contact: true }]],
  resize_keyboard: true,
  one_time_keyboard: true,
  input_field_placeholder: "Pastdagi tugmani bosing 👇",
};

const keyboard = (rows) => ({
  keyboard: rows.map((r) => r.map((text) => ({ text }))),
  resize_keyboard: true,
  // Not persistent: Telegram then shows the ⌘ button that hides and shows the menu again
  is_persistent: false,
  input_field_placeholder: "Bo'limni tanlang 👇",
});

/** Main menu: 3 rows of 2; bot admins get one more row that no one else sees. */
export async function mainMenu(userId) {
  const rows = [
    [BTN.child, BTN.attendance],
    [BTN.pay, BTN.history],
    [BTN.center, BTN.help],
  ];
  if (await bot.isBotAdmin(userId)) rows.push([BTN.stats, BTN.test]);
  return keyboard(rows);
}

/** Inline buttons two per row. */
const inlineRows = (buttons) => {
  const rows = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  return { inline_keyboard: rows };
};

// ───────────────────────── data ─────────────────────────

const CHILD_COLS = ["id", "first_name", "last_name", "institution_id", "is_active", "monthly_fee", "next_payment_date", "parent_phone_number", "parent_telegram_chat_id"];

/** Students whose parent chat is this one. */
export async function linkedChildren(chatId) {
  return hydrateAll(
    "users",
    await db("users").where({ role: "student", parent_telegram_chat_id: String(chatId) }).select(CHILD_COLS).orderBy("first_name")
  );
}

/** A student only if this chat is their parent's. */
async function ownChild(chatId, studentId) {
  const s = await findById("users", Number(studentId));
  return s && s.role === "student" && String(s.parent_telegram_chat_id) === String(chatId) ? s : null;
}

const WEEKDAYS_UZ = { Mon: "Du", Tue: "Se", Wed: "Chor", Thu: "Pay", Fri: "Ju", Sat: "Sha", Sun: "Yak" };
const daysUz = (value) =>
  String(value || "")
    .split(/[\s,]+/)
    .map((d) => WEEKDAYS_UZ[d.slice(0, 1).toUpperCase() + d.slice(1, 3).toLowerCase()])
    .filter(Boolean)
    .join(", ");

const STATUS_ICON = { present: "✅", late: "⏰", absent: "❌", excused: "📝" };
const STATUS_LABEL = { present: "Keldi", late: "Kechikdi", absent: "Kelmadi", excused: "Sababli" };
const METHOD_UZ = { cash: "naqd", card: "karta", click: "Click", payme: "Payme", uzum: "Uzum", transfer: "o'tkazma", bank_transfer: "o'tkazma", terminal: "terminal" };

/** "8600 1234 5678 9012" */
export const formatCard = (n) => String(n || "").replace(/\D/g, "").replace(/(\d{4})(?=\d)/g, "$1 ");

export function cardBrand(n) {
  const d = String(n || "").replace(/\D/g, "");
  if (d.startsWith("8600") || d.startsWith("5614")) return "Uzcard";
  if (d.startsWith("9860")) return "Humo";
  if (d.startsWith("4")) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(d)) return "Mastercard";
  return "Karta";
}


// ───────────────────────── linking ─────────────────────────

const LINK_TTL = 3600;
const linkKey = (chatId) => `tg_link:${chatId}`;
const instKey = (chatId) => `tg_session:${chatId}`;

const WELCOME =
  "Assalomu alaykum! 👋\n\n" +
  "Bu — <b>EduComfort</b> ota-onalar boti. Bu yerda farzandingizning:\n" +
  "✅ darsga kelgan-kelmaganini kuzatasiz\n" +
  "💳 oylik to'lovini karta orqali qilasiz\n" +
  "🔔 to'lov eslatmalarini olasiz\n\n" +
  "Boshlash uchun pastdagi <b>«📱 Raqamni ulashish»</b> tugmasini bosing — raqamingiz o'quv markazida yozilgan ota-ona raqami bilan solishtiriladi.";

/**
 * /start [param]. param: st_<id>_<sig> (one student's link), inst_<id> (old institution link) or nothing.
 */
export async function start(message, param = "") {
  const chatId = message.chat.id;
  const userId = message.from?.id;
  const kids = await linkedChildren(chatId);

  const studentId = bot.parseStudentParam(param);
  if (studentId) {
    const student = await findById("users", studentId);
    if (student?.role === "student") {
      if (String(student.parent_telegram_chat_id) === String(chatId)) {
        await bot.sendMessage(chatId, `✅ <b>${esc(fullName(student))}</b> allaqachon ulangan.\n\nKerakli bo'limni pastdagi menyudan tanlang 👇`, { reply_markup: await mainMenu(userId) });
        return;
      }
      await kv.setex(linkKey(chatId), LINK_TTL, String(student.id));
      const inst = student.institution_id ? await findById("institutions", student.institution_id) : null;
      const where = inst ? `<b>${esc(inst.name)}</b> o'quv markazi` : "O'quv markazi";
      await bot.sendMessage(
        chatId,
        `Assalomu alaykum! 👋\n\n${where} ota-onalar botiga xush kelibsiz.\n\n` +
          "Farzandingizni ulash uchun pastdagi <b>«📱 Raqamni ulashish»</b> tugmasini bosing. " +
          "Raqamingiz markazda yozilgan ota-ona raqami bilan solishtiriladi va mos kelsa, farzandingiz shu yerga ulanadi.",
        { reply_markup: SHARE_KEYBOARD }
      );
      return;
    }
  }

  const inst = /^inst_(\d+)$/.exec(param);
  if (inst) await kv.setex(instKey(chatId), LINK_TTL, inst[1]);

  if (kids.length && !inst) {
    const names = kids.map((k) => `<b>${esc(fullName(k))}</b>`).join(", ");
    await bot.sendMessage(chatId, `Assalomu alaykum! 👋\n\n👦 Ulangan: ${names}\n\nKerakli bo'limni pastdagi menyudan tanlang 👇`, { reply_markup: await mainMenu(userId) });
    return;
  }
  await bot.sendMessage(chatId, WELCOME, { reply_markup: SHARE_KEYBOARD });
  // Bot admins see their test corner even before they link a child of their own
  if (!kids.length && (await bot.isBotAdmin(userId))) {
    await bot.sendMessage(chatId, "🛠 Siz bot adminisiz: pastdagi menyuda faqat sizga ko'rinadigan <b>Statistika</b> va <b>Sinov xabarlari</b> bor.", { reply_markup: await mainMenu(userId) });
  }
}

/** The parent shared their own (Telegram-verified) number. */
export async function onContact(message, phone) {
  const chatId = message.chat.id;
  const userId = message.from?.id;
  const pendingStudent = parseInt((await kv.get(linkKey(chatId))) || "", 10);
  const pendingInst = parseInt((await kv.get(instKey(chatId))) || "", 10);

  let matched = [];
  if (Number.isFinite(pendingStudent)) {
    const student = await findById("users", pendingStudent);
    if (!student || !samePhone(student.parent_phone_number, phone)) {
      await bot.sendMessage(
        chatId,
        "❌ <b>Raqam mos kelmadi</b>\n\nBu raqam o'quvchining markazda yozilgan ota-ona raqamiga mos emas.\n\n" +
          "Markazga qaysi raqamingizni bergan bo'lsangiz, o'sha raqam ochilgan Telegram orqali kiring yoki markaz administratoridan raqamni to'g'rilashni so'rang.",
        { reply_markup: SHARE_KEYBOARD }
      );
      return;
    }
    // The child from the link and their brothers and sisters in the same center
    const siblings = await db("users").where({ role: "student", institution_id: student.institution_id }).whereNotNull("parent_phone_number").select("id", "parent_phone_number");
    matched = [student.id, ...siblings.filter((s) => s.id !== student.id && samePhone(s.parent_phone_number, phone)).map((s) => s.id)];
  } else {
    let q = db("users").where({ role: "student" }).whereNotNull("parent_phone_number").select("id", "parent_phone_number");
    if (Number.isFinite(pendingInst)) q = q.where("institution_id", pendingInst);
    matched = (await q).filter((s) => samePhone(s.parent_phone_number, phone)).map((s) => s.id);
  }

  if (!matched.length) {
    await bot.sendMessage(
      chatId,
      "❌ <b>O'quvchi topilmadi</b>\n\nBu raqamga biriktirilgan o'quvchi topilmadi.\n\n" +
        "O'quv markazingizdan farzandingiz uchun berilgan havolani so'rang yoki markazga to'g'ri raqamingizni yozdiring, so'ng qaytadan urinib ko'ring.",
      { reply_markup: SHARE_KEYBOARD }
    );
    return;
  }

  await db("users").whereIn("id", matched).update({ parent_telegram_chat_id: String(chatId) });
  await kv.del(linkKey(chatId));
  await kv.del(instKey(chatId));
  logger.info(`Telegram parent chat linked to ${matched.length} student(s)`);

  const kids = await linkedChildren(chatId);
  const fresh = kids.filter((k) => matched.includes(k.id));
  const insts = await db("institutions").whereIn("id", [...new Set(fresh.map((k) => k.institution_id).filter(Boolean))]).select("name");
  const lines = [
    "✅ <b>Tasdiqlandi!</b>",
    "",
    fresh.length === 1 ? `👦 Farzandingiz: <b>${esc(fullName(fresh[0]))}</b>` : `👦 Farzandlaringiz: <b>${fresh.map((k) => esc(fullName(k))).join(", ")}</b>`,
    insts.length ? `🏫 Markaz: <b>${insts.map((i) => esc(i.name)).join(", ")}</b>` : null,
    "",
    "Endi siz shu yerdan farzandingizning darsga kelgan-kelmaganini kuzatishingiz va oylik to'lovni onlayn amalga oshirishingiz mumkin.",
    "",
    "🔔 Har dars davomati va to'lov eslatmalari shu yerga avtomatik keladi.",
  ].filter((l) => l !== null);
  await bot.sendMessage(chatId, lines.join("\n"), { reply_markup: await mainMenu(userId) });
}

// ───────────────────────── menu sections ─────────────────────────

async function needChild(chatId) {
  await bot.sendMessage(chatId, "👦 Sizga hali farzand ulanmagan.\n\nUlash uchun pastdagi <b>«📱 Raqamni ulashish»</b> tugmasini bosing.", { reply_markup: SHARE_KEYBOARD });
}

/** One child → run fn for it; several → ask which (callback `${prefix}:<id>`). */
async function forChild(chatId, kids, prefix, question, fn) {
  if (!kids.length) return needChild(chatId);
  if (kids.length === 1) return fn(kids[0]);
  return bot.sendMessage(chatId, question, {
    reply_markup: inlineRows(kids.map((k) => ({ text: `👦 ${k.first_name}`, callback_data: `${prefix}:${k.id}` }))),
  });
}

async function showChild(chatId, student) {
  const [groups, inst, due] = await Promise.all([studentGroups(student.id), student.institution_id ? findById("institutions", student.institution_id) : null, studentDue(student)]);
  const lines = [`👦 <b>${esc(fullName(student))}</b>`];
  if (inst) lines.push(`🏫 ${esc(inst.name)}`);
  for (const g of groups) {
    const when = [daysUz(g.days_of_week), hhmm(g.start_time)].filter(Boolean).join(" · ");
    lines.push(`📚 ${esc(g.name)}${when ? ` — ${when}` : ""}`);
    const teacher = `${g.t_first || ""} ${g.t_last || ""}`.trim();
    if (teacher) lines.push(`👨‍🏫 O'qituvchi: ${esc(teacher)}`);
  }
  if (!groups.length) lines.push("📚 Hali guruhga qo'shilmagan");
  if (due.amount) lines.push(`💰 Oylik to'lov: <b>${money(due.amount)} so'm</b>`);
  if (due.dueDate) lines.push(`📅 Keyingi to'lov: ${uzDay(due.dueDate)}`);
  lines.push(student.is_active === false ? "🔴 Holati: vaqtincha bloklangan (to'lov qilinmagan)" : "🟢 Holati: faol");
  await bot.sendMessage(chatId, lines.join("\n"), {
    reply_markup: inlineRows([
      { text: BTN.attendance, callback_data: `att:${student.id}` },
      { text: BTN.pay, callback_data: `pay:${student.id}` },
    ]),
  });
}

async function showAttendance(chatId, student) {
  const since = localDate(new Date(), -30);
  const rows = hydrateAll(
    "attendance",
    await db("attendance as a")
      .leftJoin("groups as g", "g.id", "a.group_id")
      .where("a.student_id", student.id)
      .where("a.date", ">=", since)
      .orderBy("a.date", "desc")
      .select("a.date", "a.status", "g.name as group_name")
  );
  const lines = [`📅 <b>${esc(fullName(student))}</b> — davomat`];
  if (!rows.length) {
    lines.push("", "So'nggi 30 kunda davomat hali belgilanmagan.");
  } else {
    const n = { present: 0, late: 0, absent: 0, excused: 0 };
    for (const r of rows) if (n[r.status] !== undefined) n[r.status] += 1;
    lines.push(`So'nggi 30 kun: ✅ ${n.present} · ⏰ ${n.late} · ❌ ${n.absent}${n.excused ? ` · 📝 ${n.excused}` : ""}`, "");
    for (const r of rows.slice(0, 12)) {
      const d = String(r.date).slice(0, 10);
      lines.push(`${STATUS_ICON[r.status] || "•"} ${d.slice(8, 10)}.${d.slice(5, 7)} (${WEEKDAYS_UZ[weekdayOf(d)]}) — ${STATUS_LABEL[r.status] || r.status}${r.group_name ? ` · ${esc(r.group_name)}` : ""}`);
    }
  }
  await bot.sendMessage(chatId, lines.join("\n"));
}

async function pendingReceipt(studentId) {
  return db("payment_receipts").where({ student_id: studentId, status: "pending" }).orderBy("id", "desc").first("id", "created_at");
}

async function showPayment(chatId, student) {
  const [inst, due, pending] = await Promise.all([student.institution_id ? findById("institutions", student.institution_id) : null, studentDue(student), pendingReceipt(student.id)]);
  const lines = ["💳 <b>Oylik to'lov</b>", "", `👦 O'quvchi: <b>${esc(fullName(student))}</b>`];
  if (inst) lines.push(`🏫 ${esc(inst.name)}`);
  if (due.amount) lines.push(`💰 Summa: <b>${money(due.amount)} so'm</b>`);
  if (due.dueDate) lines.push(`📅 To'lov sanasi: ${uzDay(due.dueDate)}`);
  if (pending) lines.push("", "⏳ Siz yuborgan chek hozir tekshirilmoqda.");
  lines.push("", "To'lov usulini tanlang 👇");
  await bot.sendMessage(chatId, lines.join("\n"), { reply_markup: payMethods(student.id) });
}

/** Card or cash: the two ways a parent can pay. */
export const payMethods = (studentId) => ({
  inline_keyboard: [[{ text: "💳 Karta orqali", callback_data: `card:${studentId}` }, { text: "💵 Naqd", callback_data: `cash:${studentId}` }]],
});

async function showCash(chatId, student) {
  const [inst, due] = await Promise.all([student.institution_id ? findById("institutions", student.institution_id) : null, studentDue(student)]);
  const lines = [
    "💵 <b>Naqd to'lov</b>",
    "",
    `👦 O'quvchi: <b>${esc(fullName(student))}</b>`,
    due.amount ? `💰 Summa: <b>${money(due.amount)} so'm</b>` : null,
    "",
    "To'lovni o'quv markaziga kelib, administratorga naqd topshiring. To'lov qayd etilgach, sizga shu yerga xabar keladi.",
    inst ? "" : null,
    inst ? `🏫 <b>${esc(inst.name)}</b>` : null,
    inst?.address ? `📍 ${esc(inst.address)}` : null,
    inst?.contact_phone ? `📞 ${esc(inst.contact_phone)}` : null,
  ].filter((l) => l !== null);
  await bot.sendMessage(chatId, lines.join("\n"));
}

const PAY_TTL = 24 * 3600;
const payKey = (chatId) => `tg_pay:${chatId}`;

async function showCard(chatId, student) {
  const inst = student.institution_id ? await findById("institutions", student.institution_id) : null;
  if (!inst?.payment_card_number) {
    await bot.sendMessage(chatId, "ℹ️ Markaz hali karta raqamini kiritmagan, shuning uchun hozircha karta orqali to'lab bo'lmaydi.\n\nTo'lovni naqd amalga oshirishingiz mumkin 👇", {
      reply_markup: { inline_keyboard: [[{ text: "💵 Naqd", callback_data: `cash:${student.id}` }]] },
    });
    return;
  }
  const due = await studentDue(student);
  const digits = String(inst.payment_card_number).replace(/\D/g, "");
  await kv.setex(payKey(chatId), PAY_TTL, String(student.id));
  const lines = [
    "💳 <b>Karta orqali to'lov</b>",
    "",
    due.amount ? `Quyidagi kartaga <b>${money(due.amount)} so'm</b> o'tkazing va to'lov chekini shu chatga yuboring 📸` : "Quyidagi kartaga oylik to'lovni o'tkazing va to'lov chekini shu chatga yuboring 📸",
    "",
    "Karta raqami:",
    `<code>${formatCard(digits)}</code>`,
    inst.payment_card_holder ? `👤 Karta egasi: <b>${esc(inst.payment_card_holder)}</b>` : null,
    due.amount ? `💰 Summa: <b>${money(due.amount)} so'm</b>` : null,
    `👦 O'quvchi: ${esc(fullName(student))}`,
    "",
    "1️⃣ Karta raqamini nusxa oling (raqamni bossangiz nusxalanadi)",
    "2️⃣ Click, Payme yoki bank ilovangiz orqali shu kartaga to'lang",
    "3️⃣ To'lov chekini (skrinshot yoki rasm) shu chatga yuboring 📸",
    "",
    "Chekni markaz administratori tekshiradi va tasdiqlagach sizga xabar keladi.",
  ].filter((l) => l !== null);
  await bot.sendMessage(chatId, lines.join("\n"), {
    reply_markup: {
      inline_keyboard: [[{ text: "📋 Karta raqamini nusxalash", copy_text: { text: digits } }], [{ text: "❌ Bekor qilish", callback_data: "paycancel" }]],
    },
  });
}

async function showHistory(chatId, kids) {
  if (!kids.length) return needChild(chatId);
  const ids = kids.map((k) => k.id);
  const payments = await db("payments").whereIn("student_id", ids).orderBy("payment_date", "desc").orderBy("id", "desc").limit(30).select("student_id", "amount", "payment_method", "payment_date", "status");
  const since = new Date(Date.now() - 45 * 86_400_000);
  const receipts = hydrateAll(
    "payment_receipts",
    await db("payment_receipts").whereIn("student_id", ids).whereIn("status", ["pending", "rejected"]).where("created_at", ">=", since).orderBy("id", "desc").select("student_id", "status", "created_at", "reject_reason")
  );
  const lines = ["🧾 <b>To'lovlar tarixi</b>"];
  for (const k of kids) {
    lines.push("", `👦 <b>${esc(fullName(k))}</b>`);
    const mine = [
      ...receipts.filter((r) => r.student_id === k.id).map((r) =>
        r.status === "pending" ? `⏳ ${uzDay(localDate(new Date(r.created_at)))} — chek tekshirilmoqda` : `❌ ${uzDay(localDate(new Date(r.created_at)))} — chek rad etildi${r.reject_reason ? ` (${esc(r.reject_reason)})` : ""}`
      ),
      ...payments
        .filter((p) => p.student_id === k.id)
        .slice(0, 6)
        .map((p) => `${p.status === "completed" ? "✅" : "🕓"} ${uzDay(p.payment_date instanceof Date ? p.payment_date.toISOString() : p.payment_date)} — ${money(p.amount)} so'm${METHOD_UZ[p.payment_method] ? ` · ${METHOD_UZ[p.payment_method]}` : ""}`),
    ];
    lines.push(...(mine.length ? mine : ["Hali to'lovlar yo'q"]));
  }
  await bot.sendMessage(chatId, lines.join("\n"));
}

async function showCenter(chatId, kids) {
  if (!kids.length) return needChild(chatId);
  const insts = await db("institutions").whereIn("id", [...new Set(kids.map((k) => k.institution_id).filter(Boolean))]).select("name", "contact_phone", "contact_email", "address");
  const blocks = insts.map((i) =>
    [`🏫 <b>${esc(i.name)}</b>`, i.contact_phone ? `📞 ${esc(i.contact_phone)}` : null, i.address ? `📍 ${esc(i.address)}` : null, i.contact_email ? `✉️ ${esc(i.contact_email)}` : null]
      .filter(Boolean)
      .join("\n")
  );
  await bot.sendMessage(chatId, blocks.join("\n\n") || "Markaz ma'lumotlari topilmadi.");
}

const HELP =
  "❓ <b>Yordam</b>\n\n" +
  `${BTN.child} — guruhi, o'qituvchisi va to'lov holati\n` +
  `${BTN.attendance} — darsga kelgan-kelmagani\n` +
  `${BTN.pay} — markaz kartasiga to'lab, chek yuborish\n` +
  `${BTN.history} — to'lovlar va cheklar tarixi\n` +
  `${BTN.center} — markaz bilan bog'lanish\n\n` +
  "🔔 Har dars davomati, to'lov kunidan 3 kun oldin va to'lov kuni eslatma shu yerga avtomatik keladi.\n\n" +
  "👨‍👩‍👧 Boshqa farzandingizni ulash uchun markaz bergan havolani oching yoki /start bosib raqamingizni qayta yuboring.";

// ───────────────────────── receipts ─────────────────────────

const MAX_FILE_BYTES = 20 * 1024 * 1024; // the most a bot can download
const rcptKey = (chatId) => `tg_rcpt:${chatId}`;

/** The receipt file in a message: { fileId, uniqueId, type } or null. */
function receiptFile(message) {
  if (message.photo?.length) {
    const p = message.photo[message.photo.length - 1];
    return { fileId: p.file_id, uniqueId: p.file_unique_id, type: "image/jpeg", size: p.file_size };
  }
  const d = message.document;
  if (d && (/^image\//.test(d.mime_type || "") || d.mime_type === "application/pdf")) {
    return { fileId: d.file_id, uniqueId: d.file_unique_id, type: d.mime_type, size: d.file_size };
  }
  return null;
}

async function saveReceipt(chatId, student, file, mediaGroupId = null) {
  if (file.size && file.size > MAX_FILE_BYTES) {
    await bot.sendMessage(chatId, "Fayl juda katta. Iltimos, chekni rasm (skrinshot) qilib yuboring.");
    return;
  }
  // The same photo sent twice is one receipt
  if (file.uniqueId && !(await kv.claim(`tg_rcpt_seen:${file.uniqueId}`, 7 * 86400))) {
    await bot.sendMessage(chatId, "Bu chek allaqachon qabul qilingan ✅");
    return;
  }
  const due = await studentDue(student);
  await insert("payment_receipts", {
    institution_id: student.institution_id,
    student_id: student.id,
    chat_id: String(chatId),
    amount: due.amount || null,
    telegram_file_id: file.fileId,
    file_type: file.type,
    status: "pending",
  });
  logger.info(`Payment receipt received for student ${student.id}`);
  // One answer for an album of several photos
  if (mediaGroupId && !(await kv.claim(`tg_mg:${mediaGroupId}`, 600))) return;
  await bot.sendMessage(
    chatId,
    [
      "✅ <b>Chek qabul qilindi!</b>",
      "",
      `👦 O'quvchi: <b>${esc(fullName(student))}</b>`,
      due.amount ? `💰 Summa: ${money(due.amount)} so'm` : null,
      "⏳ Holati: tekshirilmoqda",
      "",
      "Markaz administratori chekni tekshirib tasdiqlagach, sizga «Oylik to'lov to'landi» xabari keladi.",
    ]
      .filter((l) => l !== null)
      .join("\n")
  );
}

async function onReceipt(message, file) {
  const chatId = message.chat.id;
  const kids = await linkedChildren(chatId);
  if (!kids.length) return needChild(chatId);
  let sid = parseInt((await kv.get(payKey(chatId))) || "", 10);
  if (!kids.some((k) => k.id === sid)) sid = kids.length === 1 ? kids[0].id : null;
  if (sid) return saveReceipt(chatId, kids.find((k) => k.id === sid), file, message.media_group_id);
  // Several children and no payment started: ask whose receipt it is
  await kv.setex(rcptKey(chatId), 3600, JSON.stringify(file));
  await bot.sendMessage(chatId, "🧾 Bu chek qaysi farzandingiz uchun?", {
    reply_markup: inlineRows(kids.map((k) => ({ text: `👦 ${k.first_name}`, callback_data: `rc:${k.id}` }))),
  });
}

// ───────────────────────── bot admins ─────────────────────────

async function adminStats(chatId) {
  const n = async (q) => Number((await q.count({ c: "*" }).first())?.c || 0);
  const monthStart = new Date(`${localDate().slice(0, 8)}01T00:00:00+05:00`);
  const [students, parents, cards, pending, approved] = await Promise.all([
    n(db("users").where("role", "student").whereNotNull("parent_telegram_chat_id")),
    db("users").where("role", "student").whereNotNull("parent_telegram_chat_id").countDistinct({ c: "parent_telegram_chat_id" }).first().then((r) => Number(r?.c || 0)),
    n(db("institutions").whereNotNull("payment_card_number").whereNot("payment_card_number", "")),
    n(db("payment_receipts").where("status", "pending")),
    n(db("payment_receipts").where("status", "approved").where("reviewed_at", ">=", monthStart)),
  ]);
  const { permanent, added } = await bot.listBotAdmins();
  await bot.sendMessage(
    chatId,
    [
      "📊 <b>Bot statistikasi</b>",
      "",
      `👪 Ulangan ota-onalar: <b>${parents}</b>`,
      `👦 Ulangan o'quvchilar: <b>${students}</b>`,
      `🏫 Kartasi kiritilgan markazlar: <b>${cards}</b>`,
      `⏳ Tekshirilmagan cheklar: <b>${pending}</b>`,
      `✅ Shu oy tasdiqlangan cheklar: <b>${approved}</b>`,
      `🛠 Adminlar: <b>${permanent.length + added.length}</b>`,
      "",
      "<b>Yashirin buyruqlar</b> (faqat adminlarga ishlaydi, menyuda ko'rinmaydi):",
      "/addadmin <code>ID</code> — admin qo'shish",
      "/deladmin <code>ID</code> — qo'shilgan adminni o'chirish",
      "/admins — adminlar ro'yxati",
      "/myid — o'z Telegram ID'ingiz",
    ].join("\n")
  );
}

/** Every message parents can get, sent to the admin with a sample student. */
async function adminSamples(chatId) {
  const name = "Palonchiyev Palonchi";
  const group = "Ingliz tili (B1)";
  const today = localDate();
  const inThree = localDate(new Date(), 3);
  const demo = { inline_keyboard: [[{ text: "💳 To'lov qilish", callback_data: "demo" }]] };
  await bot.sendMessage(chatId, "🧪 <b>Sinov xabarlari</b>\n\nOta-onalarga boradigan xabarlar namunasi (namuna o'quvchi bilan):");
  for (const status of ["present", "late", "absent"]) {
    await bot.sendMessage(chatId, attendanceMessage({ name, group, time: "14:00", date: today, status }));
  }
  await bot.sendMessage(
    chatId,
    `🔔 <b>Oylik to'lov eslatmasi</b>\n\n👦 Farzandingiz: <b>${name}</b>\n🏫 EduComfort Academy\n💰 Summa: <b>500 000 so'm</b>\n📅 To'lov kuni: <b>${uzDay(inThree)}</b> (3 kun qoldi)\n\nOylik to'lovni shu sanagacha amalga oshirishingizni so'raymiz. Karta orqali to'lash uchun pastdagi tugmani bosing 👇`,
    { reply_markup: demo }
  );
  await bot.sendMessage(
    chatId,
    `🔔 <b>Bugun to'lov kuni</b>\n\n👦 Farzandingiz: <b>${name}</b>\n🏫 EduComfort Academy\n💰 Summa: <b>500 000 so'm</b>\n📅 To'lov kuni: <b>bugun, ${uzDay(today)}</b>\n\nOylik to'lovni bugun amalga oshirishingizni so'raymiz. Karta orqali to'lash uchun pastdagi tugmani bosing 👇`,
    { reply_markup: demo }
  );
  await bot.sendMessage(chatId, `✅ <b>To'lov qabul qilindi</b>\n\n👦 O'quvchi: <b>${name}</b>\n💰 Summa: <b>500 000 so'm</b>\n📅 Keyingi to'lov: ${uzDay(localDate(new Date(), 30))}\n\nOylik to'lov qilganingiz uchun rahmat! 🙏`);
  await bot.sendMessage(chatId, `✅ <b>Oylik to'lov to'landi!</b>\n\n👦 O'quvchi: <b>${name}</b>\n💰 Summa: <b>500 000 so'm</b>\n\nChekingiz tekshirildi va to'lov tasdiqlandi. Oylik to'lov qilganingiz uchun rahmat! 🙏`);
  await bot.sendMessage(chatId, `❌ <b>Chek tasdiqlanmadi</b>\n\n👦 O'quvchi: <b>${name}</b>\n📝 Sabab: Chekdagi summa mos emas\n\nIltimos, to'lovni tekshirib, chekni qaytadan yuboring yoki markaz bilan bog'laning.`, { reply_markup: demo });
}

async function adminCommand(message, command, arg) {
  const chatId = message.chat.id;
  if (command === "/admins") {
    const { permanent, added } = await bot.listBotAdmins();
    const lines = ["🛠 <b>Bot adminlari</b>", "", ...permanent.map((id) => `• <code>${id}</code> (doimiy)`), ...added.map((id) => `• <code>${id}</code>`)];
    return bot.sendMessage(chatId, lines.join("\n"));
  }
  if (!/^\d{5,15}$/.test(arg || "")) {
    return bot.sendMessage(chatId, `Foydalanish: <code>${command} 123456789</code>\n\nYangi admin o'z ID'sini botga /myid yozib bilib oladi.`);
  }
  if (command === "/addadmin") {
    if (!(await bot.addBotAdmin(arg))) return bot.sendMessage(chatId, `ℹ️ <code>${arg}</code> allaqachon admin.`);
    await bot.sendMessage(arg, "🛠 Siz EduComfort botiga admin qilib qo'shildingiz. Menyuni yangilash uchun /start bosing.");
    return bot.sendMessage(chatId, `✅ <code>${arg}</code> admin qilib qo'shildi.`);
  }
  if (command === "/deladmin") {
    const { permanent } = await bot.listBotAdmins();
    if (permanent.includes(arg)) return bot.sendMessage(chatId, "Bu doimiy admin (serverda yozilgan), uni bot orqali o'chirib bo'lmaydi.");
    if (!(await bot.removeBotAdmin(arg))) return bot.sendMessage(chatId, `ℹ️ <code>${arg}</code> admin emas.`);
    return bot.sendMessage(chatId, `🗑 <code>${arg}</code> adminlikdan olindi.`);
  }
  return null;
}

// ───────────────────────── entry points ─────────────────────────

/** Any private message that is not /start, a contact or a site-login step. */
export async function onMessage(message) {
  const chatId = message.chat.id;
  const userId = message.from?.id;
  const text = (message.text || "").trim();

  const file = receiptFile(message);
  if (file) return onReceipt(message, file);
  if (message.photo || message.document) {
    return bot.sendMessage(chatId, "Iltimos, chekni rasm (skrinshot) yoki PDF ko'rinishida yuboring.");
  }

  const [command, arg] = text.split(/\s+/);
  if (command === "/myid") return bot.sendMessage(chatId, `🆔 Sizning Telegram ID'ingiz: <code>${userId}</code>`);
  if (["/addadmin", "/deladmin", "/admins"].includes(command) && (await bot.isBotAdmin(userId))) return adminCommand(message, command, arg);
  if (command === "/help") return bot.sendMessage(chatId, HELP, { reply_markup: await mainMenu(userId) });

  const kids = await linkedChildren(chatId);
  switch (text) {
    case BTN.child:
      if (!kids.length) return needChild(chatId);
      for (const k of kids) await showChild(chatId, k);
      return null;
    case BTN.attendance:
      return forChild(chatId, kids, "att", "📅 Qaysi farzandingiz davomatini ko'rasiz?", (k) => showAttendance(chatId, k));
    case BTN.pay:
      return forChild(chatId, kids, "pay", "💳 Qaysi farzandingiz uchun to'laysiz?", (k) => showPayment(chatId, k));
    case BTN.history:
      return showHistory(chatId, kids);
    case BTN.center:
      return showCenter(chatId, kids);
    case BTN.help:
      return bot.sendMessage(chatId, HELP, { reply_markup: await mainMenu(userId) });
    case BTN.stats:
      if (await bot.isBotAdmin(userId)) return adminStats(chatId);
      break;
    case BTN.test:
      if (await bot.isBotAdmin(userId)) return adminSamples(chatId);
      break;
    default:
      break;
  }
  if (!kids.length && !(await bot.isBotAdmin(userId))) return bot.sendMessage(chatId, WELCOME, { reply_markup: SHARE_KEYBOARD });
  return bot.sendMessage(chatId, "Kerakli bo'limni pastdagi menyudan tanlang 👇", { reply_markup: await mainMenu(userId) });
}

/** Inline button presses. */
export async function onCallback(query) {
  const chatId = query.message?.chat?.id;
  const data = String(query.data || "");
  if (!chatId || query.message?.chat?.type !== "private") {
    await bot.answerCallback(query.id);
    return;
  }
  if (data === "demo") {
    await bot.answerCallback(query.id, "🧪 Bu sinov xabari");
    return;
  }
  if (data === "paycancel") {
    await kv.del(payKey(chatId));
    await bot.answerCallback(query.id, "Bekor qilindi");
    await bot.sendMessage(chatId, "To'lov bekor qilindi. Istalgan payt «💳 To'lov qilish» orqali qaytadan boshlashingiz mumkin.");
    return;
  }
  const m = /^(att|pay|card|cash|rc):(\d+)$/.exec(data);
  const student = m ? await ownChild(chatId, m[2]) : null;
  if (!student) {
    await bot.answerCallback(query.id, "Bu tugma eskirgan");
    return;
  }
  await bot.answerCallback(query.id);
  if (m[1] === "att") return showAttendance(chatId, student);
  if (m[1] === "pay") return showPayment(chatId, student);
  if (m[1] === "card") return showCard(chatId, student);
  if (m[1] === "cash") return showCash(chatId, student);
  // rc: the receipt waiting for "whose is it?"
  const saved = await kv.get(rcptKey(chatId));
  if (!saved) return bot.sendMessage(chatId, "Chek topilmadi, iltimos uni qaytadan yuboring.");
  await kv.del(rcptKey(chatId));
  return saveReceipt(chatId, student, JSON.parse(saved));
}

export { payButton };
