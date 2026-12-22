/**
 * /admin/users/import — create a whole list of students (or, with role=teacher, teachers) at once from an Excel (.xlsx) or CSV file.
 *
 *   POST /preview   (multipart "file")  → the rows as they will be created, with problems marked
 *   POST /          (JSON rows)         → creates the accounts: login = phone number, password = 8 random digits
 *   GET  /template                      → an .xlsx with the expected columns
 *
 * Columns are found by their headers (Ism, Familiya, F.I.Sh, Telefon, Sinf, Guruh, Fan … in Uzbek, Russian or English).
 * Teachers get the subjects named in their "Fan" column (matched against the institution's subjects).
 * When a file has no recognisable header row, the AI (Gemini) is shown its first rows and says which column is
 * which; the rows themselves are always read and checked by this code, never made up by the AI.
 */
import bcrypt from "bcryptjs";
import { createRouter } from "../lib/router.js";
import { db, insert, where } from "../db/index.js";
import { badRequest } from "../lib/errors.js";
import { optInt } from "../lib/params.js";
import { logger } from "../lib/logger.js";
import { numericPassword } from "../lib/security.js";
import { requireUser } from "../middleware/auth.js";
import { uploader } from "../lib/storage.js";
import { Role } from "../lib/roles.js";
import { readSheet, writeSheet, SheetError } from "../lib/xlsx.js";
import { generateJson, geminiEnabled } from "../services/gemini.js";
import { generateAccessCode, formatAccessCode } from "../services/accessCode.js";
import { generateStudentToken } from "../services/users.js";
import { recordAudit } from "../services/authSessions.js";
import { addStudentToGroup, managedGroupById, setTeacherSubjects } from "../services/groups.js";
import { classSize, enrollInClass, isSchool } from "../services/school.js";
import { requireCanAssignRole, requireUserManager } from "./users.js";

const router = createRouter();
router.use(requireUser);

export const MAX_PREVIEW_ROWS = 1000;
export const MAX_CREATE_ROWS = 300;

/** Who the file lists: students (default) or teachers. */
const importRole = (v) => (v === Role.TEACHER ? Role.TEACHER : Role.STUDENT);

// ───────────────────────── column detection ─────────────────────────

/** Lower case, apostrophes dropped ("o'quvchi" → "oquvchi"), punctuation to spaces. */
const norm = (s) =>
  String(s ?? "").toLowerCase().replace(/[ʻʼ'`’‘]/g, "").replace(/[^a-z0-9а-яёўқғҳ]+/gi, " ").trim();
const has = (text, words) => words.some((w) => ` ${text} `.includes(` ${w} `) || (w.length > 3 && text.includes(w)));

const PHONE_WORDS = ["tel", "telefon", "telefoni", "phone", "mobile", "mobil", "телефон", "тел", "номер", "nomer", "raqam", "raqami", "raqamlari"];
const PARENT_WORDS = ["ota", "ona", "otasi", "onasi", "ota ona", "otaona", "parent", "parents", "родител", "родителя", "отец", "мать", "vasiy"];
const NUMBER_WORDS = ["n", "no", "nr", "t r", "tr", "tartib", "№"];

/** Which field a header cell names, or null. */
export function headerField(cell) {
  const t = norm(cell);
  if (!t) return null;
  if (cell.trim() === "№" || cell.trim() === "#" || NUMBER_WORDS.includes(t) || t.startsWith("tartib")) return "skip";
  const parent = has(t, PARENT_WORDS);
  if (has(t, PHONE_WORDS)) return parent ? "parent_phone" : "phone";
  if (parent) return t.includes("ismi") && (t.includes("otasining") || t.includes("otasi ismi")) ? "skip" : "parent_name";
  if (has(t, ["otasining ismi", "sharifi", "sharif", "отчество", "middle name", "patronymic"])) return "skip";
  if (has(t, ["fan", "fani", "fanlar", "fanlari", "предмет", "предметы", "subject", "subjects"])) return "subject";
  if (has(t, ["sinf", "sinfi", "класс", "class", "guruh", "guruhi", "группа", "group"])) return "class_name";
  const first = has(t, ["ism", "ismi", "имя", "first name", "firstname", "given name"]);
  const last = has(t, ["familiya", "familiyasi", "familya", "фамилия", "surname", "last name", "lastname", "family name"]);
  if ((first && last) || has(t, ["f i sh", "fish", "f i o", "fio", "ф и о", "фио", "full name", "fullname", "toliq ism", "oquvchi", "oquvchilar", "talaba", "ученик", "учащийся", "student", "name surname", "oqituvchi", "oqituvchilar", "ustoz", "учитель", "teacher"])) return "full_name";
  if (last) return "last_name";
  if (first || t === "name") return "first_name";
  return null;
}

const digitsOf = (v) => String(v ?? "").replace(/\D/g, "");
const looksLikePhone = (v) => { const d = digitsOf(v).length; return d >= 9 && d <= 15 && !/[a-zа-я]{2}/i.test(String(v)); };
const looksLikeName = (v) => /\p{L}{2}/u.test(v) && !/\d/.test(v);
const looksLikeClass = (v) => /^\d{1,2}\s*[-–]?\s*["«]?\p{L}?["»]?$/u.test(String(v).trim());

/** Header row (first of the top 10 rows naming two known columns) and the column of each field. */
function mappingFromHeaders(rows) {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const fields = {};
    let known = 0;
    rows[r].forEach((cell, c) => {
      const f = headerField(cell);
      if (!f) return;
      if (f !== "skip") known += 1;
      if (f !== "skip" && fields[f] == null) fields[f] = c;
    });
    if (known >= 2 && (fields.full_name != null || fields.first_name != null || fields.last_name != null)) return { headerRow: r, columns: fields };
  }
  return null;
}

/** No header row: guess from what the cells look like (phone digits, words, "5-A"). */
function mappingFromContent(rows) {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const sample = rows.filter((r) => r.some(Boolean)).slice(0, 200);
  const share = (c, test) => {
    const vals = sample.map((r) => r[c]).filter((v) => v);
    return vals.length ? vals.filter(test).length / vals.length : 0;
  };
  const columns = {};
  const phones = [];
  const names = [];
  for (let c = 0; c < width; c++) {
    if (share(c, looksLikePhone) >= 0.6) phones.push(c);
    else if (share(c, looksLikeClass) >= 0.6) columns.class_name ??= c;
    else if (share(c, looksLikeName) >= 0.6) names.push(c);
  }
  if (phones[0] != null) columns.phone = phones[0];
  if (phones[1] != null) columns.parent_phone = phones[1];
  const words = (c) => {
    const vals = sample.map((r) => r[c]).filter(Boolean);
    return vals.reduce((s, v) => s + v.split(/\s+/).length, 0) / Math.max(vals.length, 1);
  };
  const multi = names.find((c) => words(c) >= 1.8);
  if (multi != null) columns.full_name = multi;
  else if (names.length >= 2) [columns.name_a, columns.name_b] = names;
  else if (names.length === 1) columns.first_name = names[0];
  return { headerRow: -1, columns };
}

const FIELDS = ["first_name", "last_name", "full_name", "phone", "parent_phone", "parent_name", "class_name", "subject"];

/** Ask the AI which column holds what, from the first rows only. Null when AI is off or unsure. */
async function mappingFromAi(rows) {
  if (!geminiEnabled()) return null;
  const width = Math.max(0, ...rows.slice(0, 12).map((r) => r.length));
  // Phone digits are masked (9s keep the shape of a number): the AI only needs to see which column is which
  const sample = rows.slice(0, 12).map((r) => Array.from({ length: width }, (_, i) => String(r[i] ?? "").slice(0, 60).replace(/\d/g, "9")));
  const system =
    "You map the columns of a spreadsheet that lists school or learning-center students or teachers so they can be imported. " +
    "Answer only JSON: {\"header_row\": index of the header row or -1, \"first_name\": col|null, \"last_name\": col|null, " +
    "\"full_name\": col|null, \"phone\": col|null, \"parent_phone\": col|null, \"parent_name\": col|null, \"class_name\": col|null, \"subject\": col|null, " +
    "\"name_order\": \"last_first\"|\"first_last\"}. Columns and rows are 0-based. full_name is a column with the whole name " +
    "(e.g. \"Aliyev Bekzod Rustamovich\"); name_order says whether such names start with the surname. phone is the student's own " +
    "number, parent_phone the parent's. Use null for anything not present. Never invent columns.";
  try {
    const out = await generateJson([{ role: "user", parts: [{ text: JSON.stringify(sample) }] }], system, { temperature: 0 });
    const columns = {};
    for (const f of FIELDS) {
      const key = f === "phone" ? "phone" : f;
      const v = out?.[key];
      if (Number.isInteger(v) && v >= 0 && v < width) columns[f] = v;
    }
    if (columns.full_name == null && columns.first_name == null) return null;
    const headerRow = Number.isInteger(out?.header_row) && out.header_row >= -1 && out.header_row < sample.length ? out.header_row : -1;
    return { headerRow, columns, nameOrder: out?.name_order === "first_last" ? "first_last" : out?.name_order === "last_first" ? "last_first" : null };
  } catch (err) {
    logger.warn(`Import column mapping by AI failed: ${err.message}`);
    return null;
  }
}

// ───────────────────────── names and phones ─────────────────────────

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const SURNAME_END = /(ov|ova|ev|eva|yev|yeva|in|ina|skiy|skaya|ов|ова|ев|ева|ин|ина|ский|ская)$/i;
const PATRONYMIC_END = /(ovich|evich|ovna|evna|qizi|kizi|ович|евич|овна|евна|қизи|кизи)$/i;
const PATRONYMIC_WORD = /^(o['ʻʼ’‘`]?g['ʻʼ’‘`]?li|ogli|ugli|qizi|kizi|ўғли|угли|қизи|кизи)$/i;

/** Drop the patronymic ("Rustamovich", "Rustam o'g'li") from a full name's words. */
function nameWords(full) {
  let w = clean(full).split(" ").filter(Boolean);
  if (w.length >= 3 && PATRONYMIC_WORD.test(w[w.length - 1])) w = w.slice(0, -2);
  else if (w.length >= 3 && PATRONYMIC_END.test(w[w.length - 1])) w = w.slice(0, -1);
  return w;
}

/** Most lists write either "Familiya Ism" or "Ism Familiya" throughout: vote on the surname endings. */
export function guessNameOrder(fullNames) {
  let lastFirst = 0;
  let firstLast = 0;
  for (const full of fullNames) {
    const [a, b] = nameWords(full);
    if (!a || !b) continue;
    if (SURNAME_END.test(a) && !SURNAME_END.test(b)) lastFirst += 1;
    else if (SURNAME_END.test(b) && !SURNAME_END.test(a)) firstLast += 1;
  }
  // Official Uzbek lists (and most school registers) start with the surname
  return firstLast > lastFirst ? "first_last" : "last_first";
}

export function splitName(full, order) {
  const w = nameWords(full);
  if (w.length <= 1) return { first_name: w[0] || "", last_name: "" };
  if (order === "first_last") return { first_name: w[0], last_name: w.slice(1).join(" ") };
  return { first_name: w[1], last_name: w[0] };
}

/** "90 123 45 67", "+998 (90) 123-45-67", "998901234567", "8 90 123 45 67" → "+998901234567". */
export function parsePhone(value) {
  const raw = clean(value);
  if (!raw) return { phone: null };
  const firstNumber = raw.split(/[,;/]|\s{2,}|\bva\b|\bи\b/)[0];
  let d = digitsOf(firstNumber);
  if (d.length === 9) d = "998" + d;
  else if (d.length === 10 && d[0] === "8") d = "998" + d.slice(1);
  if (d.length === 12 && d.startsWith("998")) return { phone: "+" + d };
  if (d.length >= 10 && d.length <= 15 && !d.startsWith("998")) return { phone: "+" + d };
  return { phone: null, invalid: true };
}

// "5-А" (Cyrillic) and "5-A", "5 «A»", "5a" are the same class
const CYR = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "s", ч: "ch", ш: "sh", ы: "i", э: "e", ю: "yu", я: "ya", ў: "o", қ: "q", ғ: "g", ҳ: "h" };
export const classKey = (s) =>
  String(s ?? "").toLowerCase().replace(/[а-яёўқғҳ]/g, (ch) => CYR[ch] ?? ch).replace(/[\s\-–—_"«»'ʻʼ’‘`.,()]/g, "");

/** The institution's subjects by every name they go by, lower-cased. */
async function subjectIndex(institutionId) {
  const subjects = await db("subjects").where("institution_id", institutionId).select("id", "name", "name_uz", "name_ru");
  const byName = new Map();
  for (const s of subjects) for (const n of [s.name, s.name_uz, s.name_ru]) if (n) byName.set(clean(n).toLowerCase(), s);
  return byName;
}

/** "Matematika, Fizika" → the matching subjects, and whether some name matched none. */
function matchSubjects(text, byName) {
  const names = String(text ?? "").split(/[,;/\n]+/).map((n) => clean(n).toLowerCase()).filter(Boolean);
  const found = new Map();
  let missing = false;
  for (const n of names) {
    const s = byName.get(n);
    if (s) found.set(s.id, s);
    else missing = true;
  }
  return { subjects: [...found.values()], missing };
}

// ───────────────────────── reading a file into rows ─────────────────────────

/** The file's rows as students to create, each checked: name, phone, duplicates, already registered, class. */
async function buildRows(user, sheet, role = Role.STUDENT) {
  const school = await isSchool(user.institution_id);
  let mapping = mappingFromHeaders(sheet);
  let aiUsed = false;
  let nameOrder = null;
  const incomplete = (m) => !m || (m.columns.full_name == null && m.columns.first_name == null && m.columns.name_a == null) || m.columns.phone == null;
  if (!mapping) mapping = mappingFromContent(sheet);
  if (incomplete(mapping) || mapping.headerRow === -1) {
    const ai = await mappingFromAi(sheet);
    if (ai && !incomplete(ai)) {
      mapping = ai;
      nameOrder = ai.nameOrder;
      aiUsed = true;
    }
  }
  const cols = mapping.columns;
  const dataRows = sheet.map((cells, i) => ({ cells, line: i + 1 })).slice(mapping.headerRow + 1).filter((r) => r.cells.some((v) => clean(v)));

  if (cols.full_name != null) nameOrder ??= guessNameOrder(dataRows.map((r) => r.cells[cols.full_name]));
  if (cols.name_a != null) {
    // Two name columns without headers: the one whose values end like surnames is the surname
    const order = guessNameOrder(dataRows.map((r) => `${r.cells[cols.name_a] || ""} ${r.cells[cols.name_b] || ""}`));
    if (order === "last_first") { cols.last_name = cols.name_a; cols.first_name = cols.name_b; }
    else { cols.first_name = cols.name_a; cols.last_name = cols.name_b; }
  }

  // Classes (school) or groups (center) to match the "Sinf"/"Guruh" column against
  const targets = school
    ? await db("school_classes").where("institution_id", user.institution_id).select("id", "name")
    : await db("groups").where("institution_id", user.institution_id).select("id", "name");
  const byKey = new Map(targets.map((t) => [classKey(t.name), t]));
  const teachers = role === Role.TEACHER;
  const subjectsByName = teachers ? await subjectIndex(user.institution_id) : null;

  const rows = dataRows.map(({ cells, line }) => {
    const get = (f) => (cols[f] != null ? clean(cells[cols[f]]) : "");
    let firstName = get("first_name");
    let lastName = get("last_name");
    if (cols.full_name != null && !firstName) ({ first_name: firstName, last_name: lastName } = splitName(get("full_name"), nameOrder));
    if (!firstName && lastName) [firstName, lastName] = [lastName, ""];
    const phone = parsePhone(get("phone"));
    const parentPhone = parsePhone(get("parent_phone"));
    // Teachers are not placed in a class or group: their row names the subjects they teach
    const className = teachers ? "" : get("class_name");
    const target = className ? byKey.get(classKey(className)) : null;
    const subjectText = teachers ? get("subject") : "";
    const subjects = subjectText ? matchSubjects(subjectText, subjectsByName) : { subjects: [], missing: false };
    const issues = [];
    const warnings = [];
    if (!firstName) issues.push("missing_name");
    if (!phone.phone) issues.push(phone.invalid ? "invalid_phone" : "missing_phone");
    if (className && !target) warnings.push("class_not_found");
    if (subjects.missing) warnings.push("subject_not_found");
    return {
      line,
      first_name: firstName.slice(0, 100),
      last_name: lastName.slice(0, 100),
      phone_number: phone.phone,
      raw_phone: get("phone"),
      parent_phone_number: parentPhone.phone,
      parent_name: get("parent_name").slice(0, 100) || null,
      class_name: className || null,
      target_id: target?.id ?? null,
      ...(teachers ? { subject_ids: subjects.subjects.map((x) => x.id), subject_names: subjects.subjects.map((x) => x.name_uz || x.name), raw_subjects: subjectText || null } : {}),
      issues,
      warnings,
    };
  });
  await markDuplicates(rows);
  for (const r of rows) r.status = r.issues.length ? "error" : "ok";
  return { rows, columns: cols, header_row: mapping.headerRow, name_order: nameOrder, ai_used: aiUsed, school, role };
}

/** A phone can be the login of one account only: repeated in the file, or already used by an active account. */
async function markDuplicates(rows) {
  const seen = new Set();
  for (const r of rows) {
    if (!r.phone_number) continue;
    if (seen.has(r.phone_number)) r.issues.push("duplicate_in_file");
    seen.add(r.phone_number);
  }
  const phones = [...seen];
  const taken = new Set();
  for (let i = 0; i < phones.length; i += 500) {
    const chunk = phones.slice(i, i + 500);
    const found = await db("users").whereIn("phone_number", chunk).where((b) => b.where(where("users", { is_active: true })).orWhereNull("is_active")).pluck("phone_number");
    found.forEach((p) => taken.add(p));
  }
  for (const r of rows) if (r.phone_number && taken.has(r.phone_number) && !r.issues.includes("duplicate_in_file")) r.issues.push("phone_taken");
}

function requireImporter(user, role = Role.STUDENT) {
  requireUserManager(user);
  requireCanAssignRole(user, role);
  if (!user.institution_id) throw badRequest("Import is for a center or school account");
}

/** The class (school) or group (center) chosen for everyone in the file. */
async function chosenTarget(user, school, targetId) {
  if (targetId == null) return null;
  if (school) {
    const cls = await db("school_classes").where({ id: targetId, institution_id: user.institution_id }).first();
    if (!cls) throw badRequest("Sinf topilmadi");
    return cls;
  }
  return managedGroupById(user, targetId);
}

// ───────────────────────── routes ─────────────────────────

router.post("/preview", uploader({ maxMb: 5 }).single("file"), async (req) => {
  const role = importRole(req.query.role ?? req.body?.role);
  requireImporter(req.user, role);
  if (!req.file) throw badRequest("Fayl tanlanmagan");
  let sheet;
  try {
    sheet = await readSheet(req.file.buffer, req.file.originalname);
  } catch (err) {
    if (err instanceof SheetError) {
      throw badRequest(err.message === "xls"
        ? "Eski .xls fayl o'qilmaydi: Excel'da «Saqlash» → «Excel ish kitobi (.xlsx)» qilib qayta yuklang"
        : err.message === "empty" ? "Fayl bo'sh" : "Faylni o'qib bo'lmadi: .xlsx yoki .csv fayl yuklang");
    }
    throw err;
  }
  if (sheet.length > MAX_PREVIEW_ROWS + 10) throw badRequest(`Bir faylda ko'pi bilan ${MAX_PREVIEW_ROWS} ta qator bo'lsin`);
  const result = await buildRows(req.user, sheet, role);
  if (!result.rows.length) throw badRequest(role === Role.TEACHER ? "Faylda o'qituvchilar topilmadi" : "Faylda o'quvchilar topilmadi");
  const ok = result.rows.filter((r) => r.status === "ok").length;
  return { ...result, summary: { total: result.rows.length, ok, errors: result.rows.length - ok } };
});

router.post("/", async (req) => {
  const current = req.user;
  const role = importRole(req.body?.role);
  const teachers = role === Role.TEACHER;
  requireImporter(current, role);
  const who = teachers ? "o'qituvchi" : "o'quvchi";
  const input = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!input?.length) throw badRequest(`Qo'shiladigan ${who}lar yo'q`);
  if (input.length > MAX_CREATE_ROWS) throw badRequest(`Bir martada ko'pi bilan ${MAX_CREATE_ROWS} ta ${who} qo'shiladi`);
  const school = await isSchool(current.institution_id);
  const chosen = teachers ? null : await chosenTarget(current, school, optInt(req.body?.target_id));
  // Subject ids from the browser are kept only when they are this institution's subjects
  const ownSubjects = teachers
    ? new Map((await db("subjects").where("institution_id", current.institution_id).select("id", "name", "name_uz")).map((x) => [x.id, x]))
    : null;

  // Everything is checked again here: the preview came from the browser
  const rows = input.map((r, i) => {
    const phone = parsePhone(r?.phone_number);
    const parentPhone = parsePhone(r?.parent_phone_number);
    const firstName = clean(r?.first_name).slice(0, 100);
    const issues = [];
    if (!firstName) issues.push("missing_name");
    if (!phone.phone) issues.push(phone.invalid ? "invalid_phone" : "missing_phone");
    return {
      line: optInt(r?.line) ?? i + 1,
      first_name: firstName,
      last_name: clean(r?.last_name).slice(0, 100),
      phone_number: phone.phone,
      parent_phone_number: parentPhone.phone,
      parent_name: clean(r?.parent_name).slice(0, 100) || null,
      class_name: teachers ? null : clean(r?.class_name) || null,
      target_id: teachers ? null : optInt(r?.target_id),
      subject_ids: teachers && Array.isArray(r?.subject_ids) ? [...new Set(r.subject_ids.map(optInt))].filter((id) => ownSubjects.has(id)) : [],
      issues,
      warnings: [],
    };
  });
  await markDuplicates(rows);

  const targetCache = new Map();
  const targetFor = async (id) => {
    if (id == null) return null;
    if (!targetCache.has(id)) targetCache.set(id, await chosenTarget(current, school, id).catch(() => null));
    return targetCache.get(id);
  };

  const created = [];
  const failed = [];
  for (const r of rows) {
    const name = `${r.last_name} ${r.first_name}`.trim();
    if (r.issues.length) {
      failed.push({ line: r.line, name, phone_number: r.phone_number, reason: r.issues[0] });
      continue;
    }
    const password = numericPassword();
    let user;
    try {
      user = await insert("users", {
        first_name: r.first_name,
        last_name: r.last_name || null,
        phone_number: r.phone_number,
        parent_phone_number: teachers ? null : r.parent_phone_number,
        parent_name: teachers ? null : r.parent_name,
        role,
        is_active: true,
        institution_id: current.institution_id,
        password_hash: await bcrypt.hash(password, 12),
        is_super_admin: false,
        user_type: "institution",
        access_code: await generateAccessCode(),
        ...(teachers ? {} : { student_token: await generateStudentToken() }),
      });
      if (r.subject_ids.length) await setTeacherSubjects(user, r.subject_ids);
    } catch (err) {
      logger.error(`Import row ${r.line} failed: ${err.message}`);
      failed.push({ line: r.line, name, phone_number: r.phone_number, reason: "save_failed" });
      continue;
    }
    // Into the class/group chosen for everyone, else the one named in the row's "Sinf"/"Guruh" column
    const target = teachers ? null : chosen || (await targetFor(r.target_id));
    let placed = null;
    if (target) {
      try {
        if (school) {
          if ((await classSize(target.id)) >= (target.max_students ?? 30)) throw new Error("full");
          await enrollInClass(target, user.id);
        } else {
          await addStudentToGroup(current, target, user.id);
        }
        placed = target.name;
      } catch {
        r.warnings.push("not_placed");
      }
    }
    created.push({
      line: r.line,
      id: user.id,
      first_name: r.first_name,
      last_name: r.last_name,
      login: r.phone_number,
      password,
      access_code: formatAccessCode(user.access_code),
      class_name: placed,
      subjects: teachers ? r.subject_ids.map((id) => ownSubjects.get(id).name_uz || ownSubjects.get(id).name).join(", ") : undefined,
      warnings: r.warnings,
    });
  }

  logger.info(`Imported ${created.length} ${role}(s) (${failed.length} skipped) by user_id=${current.id}`);
  await recordAudit("users.imported", { req, actor: current, user: { id: null, institution_id: current.institution_id }, created: created.length, skipped: failed.length });

  const placeLabel = teachers ? "Fanlar" : school ? "Sinf" : "Guruh";
  const file = await writeSheet(
    [
      ["№", "Familiya", "Ism", "Login (telefon)", "Parol", "Kirish kodi", placeLabel],
      ...created.map((c, i) => [String(i + 1), c.last_name, c.first_name, c.login, c.password, c.access_code, (teachers ? c.subjects : c.class_name) || ""]),
    ],
    { sheetName: "Loginlar", widths: [5, 18, 16, 18, 12, 16, teachers ? 24 : 12] }
  );
  return { created, failed, file_base64: file.toString("base64"), file_name: teachers ? "oqituvchilar-loginlari.xlsx" : "oquvchilar-loginlari.xlsx" };
});

router.get("/template", async (req, res) => {
  const role = importRole(req.query.role);
  requireImporter(req.user, role);
  if (role === Role.TEACHER) {
    const file = await writeSheet(
      [
        ["Familiya", "Ism", "Telefon", "Fanlar"],
        ["Karimov", "Sardor", "+998 90 123 45 67", "Matematika"],
        ["Rahimova", "Dilnoza", "93 111 22 33", "Ona tili, Adabiyot"],
      ],
      { sheetName: "O'qituvchilar", widths: [18, 16, 20, 28] }
    );
    res.set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.set("Content-Disposition", 'attachment; filename="oqituvchilar-namuna.xlsx"');
    return res.send(file);
  }
  const school = await isSchool(req.user.institution_id);
  const place = school ? "Sinf" : "Guruh";
  const file = await writeSheet(
    [
      ["Familiya", "Ism", "Telefon", "Ota-ona telefoni", place],
      ["Aliyev", "Bekzod", "+998 90 123 45 67", "+998 91 765 43 21", school ? "5-A" : ""],
      ["Yusupova", "Aziza", "93 111 22 33", "", school ? "5-A" : ""],
    ],
    { sheetName: "O'quvchilar", widths: [18, 16, 20, 20, 10] }
  );
  res.set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.set("Content-Disposition", 'attachment; filename="oquvchilar-namuna.xlsx"');
  res.send(file);
});

export default router;
