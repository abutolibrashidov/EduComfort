/** /interactive-workbook/interactive-workbooks — workbooks of auto-checked exercises. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, insertMany, update, updateById, transaction } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt, paging, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";
import { isAdminOrHigher, isTeacher, isPlatformOwner } from "../lib/permissions.js";
import { similarity } from "../lib/text.js";
import { extractText } from "../services/documents.js";
import { saveUpload, uploader, safeFilename } from "../lib/storage.js";

const router = createRouter();
router.use(requireUser);

const EXERCISE_TYPES = ["gap_fill", "mcq", "true_false", "matching", "short_answer"];
const WORKBOOK_FIELDS = ["id", "title", "description", "subject_id", "level", "book_type", "total_exercises", "status", "created_at", "published_at"];
const EXERCISE_FIELDS = ["id", "exercise_number", "exercise_type", "exercise_text", "instructions", "options", "points", "unit_name", "lesson_name"];
const SUBMISSION_FIELDS = ["id", "exercise_id", "student_answer", "is_correct", "points_earned", "feedback", "submitted_at"];
const PROGRESS_FIELDS = [
  "workbook_id", "student_id", "total_exercises", "exercises_completed", "exercises_correct", "total_points",
  "points_earned", "completion_percentage", "time_spent_minutes", "started_at", "completed_at",
];

const workbookOut = (w) => pick(w, WORKBOOK_FIELDS, { book_type: "student_book", total_exercises: 0, status: "draft" });
const exerciseOut = (e) => pick(e, EXERCISE_FIELDS, { unit_name: "", lesson_name: "" });

// ───────────────────────── answer checking ─────────────────────────

const TRUE_WORDS = ["true", "t", "yes", "correct", "1"];
const FALSE_WORDS = ["false", "f", "no", "incorrect", "0"];

/** [is_correct, feedback] — port of app/utils/exercise_validator.ExerciseValidator. */
export function validateAnswer({ studentAnswer, correctAnswer, type, caseSensitive = false, acceptPartial = false, alternatives = [] }) {
  let given = String(studentAnswer ?? "").trim();
  let key = String(correctAnswer ?? "").trim();
  const norm = (s) => (caseSensitive ? s : s.toLowerCase());
  const alts = (alternatives || []).map((a) => norm(String(a)));

  if (type === "mcq") {
    const g = given.toUpperCase()[0] || "";
    const k = key.toUpperCase()[0] || "";
    return g === k ? [true, `Correct! The answer is ${k}. ✓`] : [false, `Incorrect. The correct answer is ${k}.`];
  }
  if (type === "true_false") {
    const g = given.toLowerCase();
    const k = key.toLowerCase();
    if (![...TRUE_WORDS, ...FALSE_WORDS].includes(g)) return [false, "Please answer with True or False."];
    const same = (TRUE_WORDS.includes(g) && TRUE_WORDS.includes(k)) || (FALSE_WORDS.includes(g) && FALSE_WORDS.includes(k));
    return same ? [true, "Correct! ✓"] : [false, `Incorrect. The correct answer is ${TRUE_WORDS.includes(k) ? "True" : "False"}.`];
  }
  if (type === "matching") {
    return given.toLowerCase() === key.toLowerCase() ? [true, "Correct! ✓"] : [false, `Incorrect. Expected: ${key}`];
  }
  if (type === "gap_fill" || type === "short_answer") {
    given = norm(given);
    key = norm(key);
    if (given === key || alts.includes(given)) return [true, "Correct! ✓"];
    if (type === "short_answer") {
      const keyWords = new Set(key.split(/\s+/).filter(Boolean));
      const common = new Set(given.split(/\s+/).filter((w) => keyWords.has(w))).size;
      if (keyWords.size && common >= keyWords.size * 0.8) return [true, "Correct! ✓"];
    }
    if (acceptPartial) {
      const s = similarity(given, key);
      const [ok, close] = type === "gap_fill" ? [0.85, 0.7] : [0.8, 0.6];
      if (s >= ok) return [true, type === "gap_fill" ? "Correct! (Minor spelling variation accepted) ✓" : "Correct! ✓"];
      if (s >= close) return [false, `Close, but not quite. Expected: ${key}`];
    }
    return [false, `Incorrect. Expected: ${key}`];
  }
  return [false, "Unknown exercise type"];
}

/** Lines that look like gaps or numbered exercises become draft gap-fill exercises. */
function parseExercises(text) {
  const out = [];
  for (const line of String(text).split("\n")) {
    if (/\[gap\]|_____|gap\s*\d*|exercise\s*\d+|question\s*\d+/i.test(line)) {
      out.push({ exercise_number: out.length + 1, exercise_type: "gap_fill", exercise_text: line, instructions: "Fill in the gap", correct_answer: "[TO_BE_FILLED_BY_TEACHER]", points: 1 });
    }
  }
  return out;
}

// ───────────────────────── access ─────────────────────────

function canAuthor(user) {
  return isTeacher(user) || isAdminOrHigher(user) || isPlatformOwner(user);
}

async function loadWorkbook(id) {
  const w = await findById("interactive_workbooks", id);
  if (!w) throw notFound("Workbook not found");
  return w;
}

/** Creator, or an admin of the creator's institution. */
function ensureCanManage(w, user) {
  if (isPlatformOwner(user) || w.created_by_id === user.id) return;
  if (isAdminOrHigher(user) && w.institution_id != null && w.institution_id === user.institution_id) return;
  throw forbidden("Not authorized");
}

function ensureCanView(w, user) {
  if (w.institution_id != null && !isPlatformOwner(user) && w.institution_id !== user.institution_id) throw forbidden("Not authorized to view this workbook");
  if (w.status !== "published" && w.created_by_id !== user.id && !isAdminOrHigher(user) && !isPlatformOwner(user)) {
    throw forbidden("Not authorized to view this workbook");
  }
}

function parseExercise(body) {
  const d = validateBody(body, {
    exercise_number: "int", exercise_type: "string", exercise_text: "string", instructions: "string?",
    options: "object?", correct_answer: "string", correct_answers_list: "array?", case_sensitive: "bool?",
    accept_partial: "bool?", points: "int?", unit_name: "string?", lesson_name: "string?",
  });
  if (!EXERCISE_TYPES.includes(d.exercise_type)) throw validationError([["exercise_type", `Input should be ${EXERCISE_TYPES.join(", ")}`, "enum"]]);
  return {
    exercise_number: Number(d.exercise_number),
    exercise_type: d.exercise_type,
    exercise_text: d.exercise_text,
    instructions: d.instructions ?? null,
    options: d.options ?? null,
    correct_answer: d.correct_answer,
    correct_answers_list: d.correct_answers_list ?? null,
    case_sensitive: Boolean(d.case_sensitive),
    accept_partial: Boolean(d.accept_partial),
    points: d.points != null ? Number(d.points) : 1,
    unit_name: d.unit_name ?? "",
    lesson_name: d.lesson_name ?? "",
  };
}

async function refreshTotal(workbookId) {
  const n = Number((await db("workbook_exercises").where("workbook_id", workbookId).count({ c: "*" }).first())?.c || 0);
  await update("interactive_workbooks", { id: workbookId }, { total_exercises: n });
  return n;
}

// ───────────────────────── routes ─────────────────────────

router.post("", async (req, res) => {
  if (!canAuthor(req.user)) throw forbidden("Only teachers can create workbooks");
  const d = validateBody(req.body, { title: "string", description: "string?", subject_id: "int", level: "string?", book_type: "string?" });
  const w = await insert("interactive_workbooks", {
    title: d.title,
    description: d.description ?? null,
    subject_id: Number(d.subject_id),
    level: d.level ?? null,
    book_type: d.book_type || "student_book",
    created_by_id: req.user.id,
    institution_id: req.user.institution_id,
  });
  return status(res, 201, workbookOut(w));
});

router.get("", async (req) => {
  const { skip, limit } = paging(req.query, { limit: 20, max: 200 });
  let q = db("interactive_workbooks");
  if (!isPlatformOwner(req.user)) q = q.where((b) => b.where("institution_id", req.user.institution_id).orWhereNull("institution_id"));
  const subjectId = optInt(req.query.subject_id);
  if (subjectId) q = q.where("subject_id", subjectId);
  if (req.query.status) q = q.where("status", req.query.status);
  if (!isAdminOrHigher(req.user) && !isPlatformOwner(req.user)) {
    // Teachers also see their own drafts
    q = q.where((b) => b.where("status", "published").orWhere("created_by_id", req.user.id));
  }
  return hydrateAll("interactive_workbooks", await q.orderBy("created_at", "desc").offset(skip).limit(limit)).map(workbookOut);
});

router.put("/exercises/:exerciseId", async (req) => {
  const ex = await findById("workbook_exercises", intParam(req.params.exerciseId, "exercise_id"));
  if (!ex) throw notFound("Exercise not found");
  ensureCanManage(await loadWorkbook(ex.workbook_id), req.user);
  const data = parseExercise(req.body);
  return exerciseOut(await updateById("workbook_exercises", ex.id, data));
});

router.get("/:workbookId", async (req) => {
  const w = await loadWorkbook(intParam(req.params.workbookId, "workbook_id"));
  ensureCanView(w, req.user);
  const exercises = hydrateAll("workbook_exercises", await db("workbook_exercises").where("workbook_id", w.id).orderBy("exercise_number"));
  return { ...workbookOut(w), exercises: exercises.map(exerciseOut) };
});

// The teacher screen sends this as multipart/form-data: .none() parses those fields, so "Publish" really
// publishes (before, the body arrived empty and the workbook silently stayed a draft students never saw)
router.put("/:workbookId", uploader({ maxMb: 1 }).none(), async (req) => {
  const w = await loadWorkbook(intParam(req.params.workbookId, "workbook_id"));
  ensureCanManage(w, req.user);
  const b = req.body || {};
  const patch = {};
  if (b.title) patch.title = b.title;
  if (b.description) patch.description = b.description;
  if (b.status) {
    if (!["draft", "published", "archived"].includes(b.status)) throw badRequest("Invalid status");
    patch.status = b.status;
    if (b.status === "published") patch.published_at = new Date();
  }
  return workbookOut(await updateById("interactive_workbooks", w.id, patch));
});

/** Upload a PDF/DOCX; its text is stored and gap-like lines become draft exercises. */
router.post("/:workbookId/upload", uploader({ maxMb: 50 }).single("file"), async (req) => {
  const w = await loadWorkbook(intParam(req.params.workbookId, "workbook_id"));
  ensureCanManage(w, req.user);
  if (!req.file) throw validationError([["file", "Field required", "missing"]]);
  const name = safeFilename(req.file.originalname);
  const type = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  if (!["pdf", "docx"].includes(type)) throw badRequest("Only PDF/DOCX files are allowed");

  await saveUpload(req.file, "workbooks", { filename: `${w.id}_${name}` });
  const text = await extractText(req.file.buffer, name).catch(() => "");
  const found = parseExercises(text);
  const start = Number((await db("workbook_exercises").where("workbook_id", w.id).max({ m: "exercise_number" }).first())?.m || 0);
  await transaction(async (trx) => {
    await update("interactive_workbooks", { id: w.id }, { extracted_text: text }, trx);
    await insertMany("workbook_exercises", found.map((e) => ({ ...e, exercise_number: start + e.exercise_number, workbook_id: w.id, unit_name: "", lesson_name: "" })), trx);
  });
  await refreshTotal(w.id);
  return workbookOut(await loadWorkbook(w.id));
});

router.post("/:workbookId/exercises", async (req, res) => {
  const w = await loadWorkbook(intParam(req.params.workbookId, "workbook_id"));
  ensureCanManage(w, req.user);
  const ex = await insert("workbook_exercises", { ...parseExercise(req.body), workbook_id: w.id });
  await refreshTotal(w.id);
  return status(res, 201, exerciseOut(ex));
});

router.get("/:workbookId/exercises", async (req) => {
  const w = await loadWorkbook(intParam(req.params.workbookId, "workbook_id"));
  ensureCanView(w, req.user);
  return hydrateAll("workbook_exercises", await db("workbook_exercises").where("workbook_id", w.id).orderBy("exercise_number")).map(exerciseOut);
});

/** Auto-checked answer; progress is kept per student and workbook. */
router.post("/:workbookId/exercises/:exerciseId/submit", async (req, res) => {
  if (req.user.role !== "student") throw forbidden("Only students can submit exercises");
  const w = await loadWorkbook(intParam(req.params.workbookId, "workbook_id"));
  ensureCanView(w, req.user);
  const ex = await findOne("workbook_exercises", { id: intParam(req.params.exerciseId, "exercise_id"), workbook_id: w.id });
  if (!ex) throw notFound("Exercise not found");
  const { student_answer } = validateBody(req.body, { student_answer: "string" });

  const [isCorrect, feedback] = validateAnswer({
    studentAnswer: student_answer,
    correctAnswer: ex.correct_answer,
    type: ex.exercise_type,
    caseSensitive: ex.case_sensitive,
    acceptPartial: ex.accept_partial,
    alternatives: ex.correct_answers_list,
  });
  const points = isCorrect ? ex.points || 0 : 0;

  const sub = await transaction(async (trx) => {
    const s = await insert("student_exercise_submissions", { workbook_id: w.id, exercise_id: ex.id, student_id: req.user.id, student_answer, is_correct: isCorrect, points_earned: points, feedback }, trx);
    const total = Number((await trx("workbook_exercises").where("workbook_id", w.id).count({ c: "*" }).first())?.c || 0);
    const totalPoints = Number((await trx("workbook_exercises").where("workbook_id", w.id).sum({ s: "points" }).first())?.s || 0);
    // Progress counts each exercise once, using the student's latest answer to it
    const latest = await trx("student_exercise_submissions as s")
      .where({ "s.workbook_id": w.id, "s.student_id": req.user.id })
      .whereIn("s.id", trx("student_exercise_submissions").where({ workbook_id: w.id, student_id: req.user.id }).groupBy("exercise_id").max("id"))
      .select("s.is_correct", "s.points_earned");
    const done = latest.length;
    const correct = latest.filter((r) => r.is_correct === true || r.is_correct === 1).length;
    const earned = latest.reduce((acc, r) => acc + Number(r.points_earned || 0), 0);
    const patch = {
      total_exercises: total,
      exercises_completed: done,
      exercises_correct: correct,
      total_points: totalPoints,
      points_earned: earned,
      completion_percentage: total ? (done / total) * 100 : 0,
      completed_at: total && done >= total ? new Date() : null,
    };
    const progress = await findOne("workbook_progress", { workbook_id: w.id, student_id: req.user.id }, trx);
    if (progress) await update("workbook_progress", { id: progress.id }, patch, trx);
    else await insert("workbook_progress", { workbook_id: w.id, student_id: req.user.id, ...patch }, trx);
    return s;
  });
  return status(res, 201, pick(sub, SUBMISSION_FIELDS));
});

router.get("/:workbookId/my-submissions", async (req) => {
  const rows = await db("student_exercise_submissions").where({ workbook_id: intParam(req.params.workbookId, "workbook_id"), student_id: req.user.id }).orderBy("id");
  return hydrateAll("student_exercise_submissions", rows).map((s) => pick(s, SUBMISSION_FIELDS));
});

router.get("/:workbookId/my-progress", async (req) => {
  const p = await findOne("workbook_progress", { workbook_id: intParam(req.params.workbookId, "workbook_id"), student_id: req.user.id });
  if (!p) throw notFound("No progress found");
  return pick(p, PROGRESS_FIELDS);
});

router.get("/:workbookId/dashboard", async (req) => {
  const w = await loadWorkbook(intParam(req.params.workbookId, "workbook_id"));
  ensureCanView(w, req.user);
  const progress = await findOne("workbook_progress", { workbook_id: w.id, student_id: req.user.id });
  const exercises = hydrateAll("workbook_exercises", await db("workbook_exercises").where("workbook_id", w.id).orderBy("exercise_number"));
  const subs = hydrateAll("student_exercise_submissions", await db("student_exercise_submissions").where({ workbook_id: w.id, student_id: req.user.id }).orderBy("id"));
  const byExercise = {};
  for (const s of subs) byExercise[s.exercise_id] = pick(s, SUBMISSION_FIELDS);
  return { workbook: workbookOut(w), exercises: exercises.map(exerciseOut), progress: progress ? pick(progress, PROGRESS_FIELDS) : null, student_submissions: byExercise };
});

router.get("/:workbookId/all-submissions", async (req) => {
  const w = await loadWorkbook(intParam(req.params.workbookId, "workbook_id"));
  ensureCanManage(w, req.user);
  return hydrateAll("student_exercise_submissions", await db("student_exercise_submissions").where("workbook_id", w.id).orderBy("id")).map((s) => ({
    ...pick(s, SUBMISSION_FIELDS),
    student_id: s.student_id,
  }));
});

router.get("/:workbookId/statistics", async (req) => {
  const w = await loadWorkbook(intParam(req.params.workbookId, "workbook_id"));
  ensureCanManage(w, req.user);
  const subs = hydrateAll("student_exercise_submissions", await db("student_exercise_submissions").where("workbook_id", w.id));
  const total = subs.length;
  const correct = subs.filter((s) => s.is_correct).length;
  return {
    workbook_id: w.id,
    total_submissions: total,
    correct_answers: correct,
    incorrect_answers: total - correct,
    success_rate: total ? (correct / total) * 100 : 0,
    average_score: total ? subs.reduce((a, s) => a + (s.points_earned || 0), 0) / total : 0,
  };
});

export default router;
