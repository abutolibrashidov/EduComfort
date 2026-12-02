/** /interactive-books — AI-processed books: units, exercises, student answers and progress, teacher review. */
import crypto from "node:crypto";
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, updateById, where, transaction } from "../db/index.js";
import { HttpError, badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optBool, paging, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";
import { isTeacher, isAdminOrHigher } from "../lib/permissions.js";
import { saveUpload, deleteStored, uploader, extOf, safeFilename } from "../lib/storage.js";
import { enqueue, processBookWithAI } from "../services/bookProcessing.js";

const router = createRouter();
router.use(requireUser);

const BOOK_FIELDS = [
  "id", "title", "author", "subject", "grade_level", "isbn", "publisher", "language", "file_path", "file_type",
  "file_size_bytes", "total_pages", "processing_status", "ai_model_used", "ai_processing_cost", "overall_confidence",
  "needs_manual_review", "is_published", "created_at", "updated_at",
];
const UNIT_FIELDS = [
  "id", "book_id", "unit_number", "title", "description", "start_page", "end_page", "page_count", "learning_objectives",
  "prerequisites", "estimated_duration_min", "difficulty_level", "ai_confidence", "needs_review", "created_at",
];
const EXERCISE_FIELDS = [
  "id", "unit_id", "book_id", "exercise_number", "sequence_order", "exercise_type", "question_text", "instructions",
  "options", "correct_answer", "points", "hints", "explanation", "auto_gradable", "requires_teacher_grading",
  "ai_confidence", "needs_review", "created_at",
];
const ANSWER_FIELDS = ["id", "student_id", "exercise_id", "submitted_answer", "is_correct", "points_earned", "points_possible", "auto_feedback", "teacher_feedback", "attempt_number", "submitted_at"];
const UNIT_PROGRESS_FIELDS = ["id", "student_id", "unit_id", "book_id", "status", "completion_percentage", "total_exercises", "exercises_attempted", "exercises_correct", "score_percentage", "time_spent_seconds", "last_accessed_at"];
const BOOK_PROGRESS_FIELDS = ["id", "student_id", "book_id", "status", "completion_percentage", "total_units", "units_completed", "total_exercises", "exercises_attempted", "exercises_correct", "overall_score_percentage", "total_time_spent_seconds", "current_unit_id", "last_accessed_at"];

const bookOut = (b) => pick(b, BOOK_FIELDS);
const unitOut = (u) => pick({ ...u, page_count: u.page_count ?? (u.end_page && u.start_page ? u.end_page - u.start_page + 1 : null) }, UNIT_FIELDS);
const isStaff = (u) => isTeacher(u) || isAdminOrHigher(u);
const PUBLISHED = () => where("books", { is_published: true }).is_published;

/** A book of the caller's institution; students only see published books. */
async function ownBook(req, id, { forStudents = true } = {}) {
  const book = await findOne("books", { id, institution_id: req.user.institution_id });
  if (!book) throw notFound("Book not found");
  if (forStudents && !isStaff(req.user) && !book.is_published) throw forbidden("Book not published");
  return book;
}

function staffOnly(user) {
  if (!isStaff(user)) throw forbidden("Permission denied");
}

// Literal paths before /:bookId
router.get("/needs-review", async (req) => {
  staffOnly(req.user);
  const rows = await db("exercises as e")
    .join("books as b", "b.id", "e.book_id")
    .where("b.institution_id", req.user.institution_id)
    .where("e.needs_review", where("exercises", { needs_review: true }).needs_review)
    .orderBy("e.ai_confidence", "asc")
    .select("e.*");
  return hydrateAll("exercises", rows).map((e) => pick(e, EXERCISE_FIELDS));
});

router.post("/upload", uploader({ maxMb: 100 }).single("file"), async (req, res) => {
  staffOnly(req.user);
  const file = req.file;
  if (!file) throw validationError([["file", "Field required", "missing"]]);
  if (!req.body?.title) throw validationError([["title", "Field required", "missing"]]);
  const ext = extOf(file.originalname);
  const allowed = [".pdf", ".docx", ".doc", ".epub"];
  if (!allowed.includes(ext)) throw badRequest(`File type ${ext} not supported. Allowed: ${allowed.join(", ")}`);

  // Re-uploading the same file returns the existing book
  const hash = crypto.createHash("sha256").update(file.buffer).digest("hex");
  const existing = await findOne("books", { institution_id: req.user.institution_id, file_hash: hash });
  if (existing) return status(res, 201, bookOut(existing));

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
  const url = await saveUpload(file, `interactive_books/${req.user.institution_id ?? "global"}`, { filename: `${stamp}_${safeFilename(file.originalname)}` });
  const book = await insert("books", {
    title: req.body.title,
    author: req.body.author || null,
    subject: req.body.subject || null,
    grade_level: req.body.grade_level || null,
    file_path: url.startsWith("/") ? url.slice(1) : url,
    file_type: ext.slice(1),
    file_size_bytes: file.size,
    processing_status: "pending",
    institution_id: req.user.institution_id,
    uploaded_by_user_id: req.user.id,
    file_hash: hash,
  });
  if (optBool(req.body.trigger_ai) ?? true) {
    await update("books", { id: book.id }, { ai_processing_job_id: `bg_task_${book.id}` });
    enqueue(`ai_book_${book.id}`, () => processBookWithAI(book.id));
  }
  return status(res, 201, bookOut(await findById("books", book.id)));
});

router.get("", async (req) => {
  const { skip, limit } = paging(req.query, { limit: 100, max: 500 });
  let q = db("books").where("institution_id", req.user.institution_id);
  if (req.query.subject) q = q.where("subject", req.query.subject);
  if (req.query.grade_level) q = q.where("grade_level", req.query.grade_level);
  const pub = optBool(req.query.is_published);
  if (pub != null) q = q.where("is_published", where("books", { is_published: pub }).is_published);
  if (!isStaff(req.user)) q = q.where("is_published", PUBLISHED());
  return hydrateAll("books", await q.orderBy("created_at", "desc").offset(skip).limit(limit)).map(bookOut);
});

// ───────────────────────── units ─────────────────────────

async function unitWithBook(req, unitId, opts) {
  const unit = await findById("units", unitId);
  if (!unit) throw notFound("Unit not found");
  return { unit, book: await ownBook(req, unit.book_id, opts) };
}

router.get("/units/:unitId", async (req) => {
  const { unit } = await unitWithBook(req, intParam(req.params.unitId, "unit_id"));
  const exercises = hydrateAll("exercises", await db("exercises").where("unit_id", unit.id).orderBy("sequence_order"));
  return { ...unitOut(unit), exercises: exercises.map((e) => pick(e, EXERCISE_FIELDS)) };
});

router.put("/units/:unitId", async (req) => {
  staffOnly(req.user);
  const { unit } = await unitWithBook(req, intParam(req.params.unitId, "unit_id"), { forStudents: false });
  const patch = {};
  for (const k of ["title", "description", "learning_objectives", "content_text", "teacher_notes"]) if (req.body?.[k] !== undefined) patch[k] = req.body[k];
  return unitOut(await updateById("units", unit.id, patch));
});

router.get("/units/:unitId/exercises", async (req) => {
  const { unit } = await unitWithBook(req, intParam(req.params.unitId, "unit_id"));
  return hydrateAll("exercises", await db("exercises").where("unit_id", unit.id).orderBy("sequence_order")).map((e) => pick(e, EXERCISE_FIELDS));
});

router.get("/units/:unitId/my-progress", async (req) => {
  const { unit, book } = await unitWithBook(req, intParam(req.params.unitId, "unit_id"));
  if (!book.is_published) throw notFound("Book not found or not published");
  let p = await findOne("unit_progress", { student_id: req.user.id, unit_id: unit.id });
  if (!p) p = await insert("unit_progress", { student_id: req.user.id, unit_id: unit.id, book_id: unit.book_id, status: "not_started" });
  return pick(p, UNIT_PROGRESS_FIELDS);
});

router.post("/units/:unitId/progress", async (req) => {
  const { unit } = await unitWithBook(req, intParam(req.params.unitId, "unit_id"));
  const now = new Date();
  let p = await findOne("unit_progress", { student_id: req.user.id, unit_id: unit.id });
  if (!p) p = await insert("unit_progress", { student_id: req.user.id, unit_id: unit.id, book_id: unit.book_id, status: "in_progress", started_at: now });
  const patch = { last_accessed_at: now, access_count: (p.access_count || 0) + 1 };
  if (req.body?.current_page) patch.current_page = Number(req.body.current_page);
  if (req.body?.time_spent_seconds) patch.time_spent_seconds = (p.time_spent_seconds || 0) + Number(req.body.time_spent_seconds);
  if (p.status === "not_started") Object.assign(patch, { status: "in_progress", started_at: now });
  const updated = await updateById("unit_progress", p.id, patch);
  await refreshBookProgress(req.user.id, unit.book_id);
  return pick(updated, UNIT_PROGRESS_FIELDS);
});

// ───────────────────────── exercises ─────────────────────────

async function exerciseWithBook(req, exerciseId, opts) {
  const ex = await findById("exercises", exerciseId);
  if (!ex) throw notFound("Exercise not found");
  return { ex, book: await ownBook(req, ex.book_id, opts) };
}

router.get("/exercises/:exerciseId", async (req) => {
  const { ex } = await exerciseWithBook(req, intParam(req.params.exerciseId, "exercise_id"));
  return pick(ex, EXERCISE_FIELDS);
});

router.put("/exercises/:exerciseId", async (req) => {
  staffOnly(req.user);
  const { ex } = await exerciseWithBook(req, intParam(req.params.exerciseId, "exercise_id"), { forStudents: false });
  const patch = {};
  for (const k of ["question_text", "options", "correct_answer", "explanation", "teacher_corrections"]) if (req.body?.[k] !== undefined) patch[k] = req.body[k];
  return pick(await updateById("exercises", ex.id, patch), EXERCISE_FIELDS);
});

/** Auto-graded for multiple choice and true/false; other types wait for the teacher. */
router.post("/exercises/:exerciseId/submit", async (req) => {
  const { ex, book } = await exerciseWithBook(req, intParam(req.params.exerciseId, "exercise_id"));
  if (!book.is_published) throw forbidden("Book not available");
  if (req.body?.submitted_answer === undefined) throw validationError([["submitted_answer", "Field required", "missing"]]);
  const submitted = req.body.submitted_answer;

  const attempts = Number((await db("student_answers").where({ student_id: req.user.id, exercise_id: ex.id }).count({ c: "*" }).first())?.c || 0);
  let isCorrect = null;
  let feedback = null;
  if (ex.auto_gradable) {
    const key = ex.correct_answer;
    if (ex.exercise_type === "multiple_choice") isCorrect = String(submitted).toUpperCase() === String(key).toUpperCase();
    else if (ex.exercise_type === "true_false") isCorrect = String(submitted).toLowerCase() === String(key).toLowerCase();
    if (isCorrect) feedback = "Correct! Well done.";
    else if (isCorrect === false) feedback = `Incorrect. The correct answer is: ${typeof key === "string" ? key : JSON.stringify(key)}`;
  }
  const answer = await insert("student_answers", {
    student_id: req.user.id,
    exercise_id: ex.id,
    unit_id: ex.unit_id,
    book_id: ex.book_id,
    submitted_answer: submitted,
    is_correct: isCorrect,
    points_earned: isCorrect ? ex.points || 0 : 0,
    points_possible: ex.points || 0,
    auto_feedback: feedback,
    attempt_number: attempts + 1,
    time_spent_seconds: req.body.time_spent_seconds ?? null,
    confidence_level: req.body.confidence_level ?? null,
  });
  await refreshUnitProgress(req.user.id, ex.unit_id, ex.book_id);
  await refreshBookProgress(req.user.id, ex.book_id);
  return pick(answer, ANSWER_FIELDS);
});

router.post("/exercises/:exerciseId/review", async (req) => {
  staffOnly(req.user);
  const { ex } = await exerciseWithBook(req, intParam(req.params.exerciseId, "exercise_id"), { forStudents: false });
  const d = validateBody(req.body, { review_type: "string?", action: "string", review_notes: "string?", quality_rating: "int?", original_data: "object?", corrected_data: "object?" });
  if (!["approved", "corrected", "rejected", "flagged"].includes(d.action)) throw validationError([["action", "Input should be 'approved', 'corrected', 'rejected' or 'flagged'", "enum"]]);
  if (d.quality_rating != null && (d.quality_rating < 1 || d.quality_rating > 5)) throw validationError([["quality_rating", "Input should be between 1 and 5", "less_than_equal"]]);
  const review = await transaction(async (trx) => {
    const r = await insert("teacher_reviews", {
      teacher_id: req.user.id, exercise_id: ex.id, unit_id: ex.unit_id, book_id: ex.book_id, review_type: "exercise", action: d.action,
      original_data: d.original_data ?? null, corrected_data: d.corrected_data ?? null, review_notes: d.review_notes ?? null, quality_rating: d.quality_rating ?? null,
    }, trx);
    const patch = { needs_review: false, reviewed_by_user_id: req.user.id, reviewed_at: new Date() };
    if (d.action === "corrected" && d.corrected_data) patch.teacher_corrections = d.corrected_data;
    await update("exercises", { id: ex.id }, patch, trx);
    return r;
  });
  return pick(review, ["id", "teacher_id", "review_type", "action", "book_id", "unit_id", "exercise_id", "review_notes", "quality_rating", "reviewed_at"]);
});

// ───────────────────────── books ─────────────────────────

router.get("/ai-logs/:bookId", async (req) => {
  staffOnly(req.user);
  const book = await ownBook(req, intParam(req.params.bookId, "book_id"), { forStudents: false });
  return hydrateAll("ai_processing_logs", await db("ai_processing_logs").where("book_id", book.id).orderBy("created_at", "desc"));
});

router.get("/:bookId", async (req) => {
  const book = await ownBook(req, intParam(req.params.bookId, "book_id"));
  const units = hydrateAll("units", await db("units").where("book_id", book.id).orderBy("unit_number"));
  return { ...bookOut(book), units: units.map(unitOut) };
});

router.put("/:bookId", async (req) => {
  staffOnly(req.user);
  const book = await ownBook(req, intParam(req.params.bookId, "book_id"), { forStudents: false });
  const patch = {};
  for (const k of ["title", "author", "subject", "grade_level", "is_published", "review_notes"]) if (req.body?.[k] !== undefined) patch[k] = req.body[k];
  return bookOut(await updateById("books", book.id, patch));
});

router.put("/:bookId/publish", async (req) => {
  staffOnly(req.user);
  const book = await ownBook(req, intParam(req.params.bookId, "book_id"), { forStudents: false });
  if (book.processing_status !== "completed") throw badRequest("Cannot publish book that hasn't completed processing");
  return bookOut(await updateById("books", book.id, { is_published: true }));
});

router.delete("/:bookId", async (req, res) => {
  const book = await ownBook(req, intParam(req.params.bookId, "book_id"), { forStudents: false });
  if (!isAdminOrHigher(req.user) && book.uploaded_by_user_id !== req.user.id) throw forbidden("IB_ROUTER: Permission denied to delete this book");
  await transaction(async (trx) => {
    for (const t of ["student_answers", "teacher_reviews", "unit_progress", "book_progress", "exercises", "ai_processing_logs"]) {
      await trx(t).where("book_id", book.id).del();
    }
    await trx("units").where("book_id", book.id).del();
    await trx("books").where("id", book.id).del();
  });
  await deleteStored(book.file_path.startsWith("http") ? book.file_path : `/${book.file_path}`);
  res.status(204).end();
});

router.get("/:bookId/units", async (req) => {
  const book = await ownBook(req, intParam(req.params.bookId, "book_id"));
  return hydrateAll("units", await db("units").where("book_id", book.id).orderBy("unit_number")).map(unitOut);
});

router.get("/:bookId/my-progress", async (req) => {
  const book = await findOne("books", { id: intParam(req.params.bookId, "book_id"), institution_id: req.user.institution_id, is_published: true });
  if (!book) throw notFound("Book not found or not published");
  let p = await findOne("book_progress", { student_id: req.user.id, book_id: book.id });
  if (!p) p = await insert("book_progress", { student_id: req.user.id, book_id: book.id, status: "not_started" });
  return pick(p, BOOK_PROGRESS_FIELDS);
});

router.post("/:bookId/process-with-ai", async (req) => {
  staffOnly(req.user);
  const book = await ownBook(req, intParam(req.params.bookId, "book_id"), { forStudents: false });
  if (book.processing_status === "processing") throw new HttpError(400, "Book is already being processed");
  const jobId = `manual_trigger_${book.id}_${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}`;
  await update("books", { id: book.id }, { processing_status: "pending", ai_processing_job_id: jobId });
  enqueue(jobId, () => processBookWithAI(book.id));
  return { message: "AI processing triggered", book_id: book.id, job_id: jobId };
});

router.get("/:bookId/processing-status", async (req) => {
  const book = await ownBook(req, intParam(req.params.bookId, "book_id"), { forStudents: false });
  const logs = hydrateAll("ai_processing_logs", await db("ai_processing_logs").where("book_id", book.id).orderBy("created_at", "desc"));
  const n = async (q) => Number((await q.count({ c: "*" }).first())?.c || 0);
  return {
    book_id: book.id,
    title: book.title,
    processing_status: book.processing_status,
    ai_model_used: book.ai_model_used,
    ai_processing_cost: book.ai_processing_cost,
    overall_confidence: book.overall_confidence,
    needs_manual_review: book.needs_manual_review,
    is_published: book.is_published,
    statistics: {
      total_units: await n(db("units").where("book_id", book.id)),
      total_exercises: await n(db("exercises").where("book_id", book.id)),
      exercises_needing_review: await n(db("exercises").where({ book_id: book.id, needs_review: where("exercises", { needs_review: true }).needs_review })),
    },
    ai_logs: logs.map((l) => ({
      job_id: l.job_id, operation_type: l.operation_type, status: l.status, tokens_used: l.tokens_used, cost_usd: l.cost_usd,
      confidence_score: l.confidence_score, error_message: l.error_message, created_at: l.created_at,
    })),
  };
});

// ───────────────────────── progress roll-ups ─────────────────────────

async function refreshUnitProgress(studentId, unitId, bookId) {
  const now = new Date();
  let p = await findOne("unit_progress", { student_id: studentId, unit_id: unitId });
  if (!p) p = await insert("unit_progress", { student_id: studentId, unit_id: unitId, book_id: bookId, status: "in_progress", started_at: now });
  const total = Number((await db("exercises").where("unit_id", unitId).count({ c: "*" }).first())?.c || 0);
  const answers = () => db("student_answers").where({ student_id: studentId, unit_id: unitId });
  const attempted = Number((await answers().countDistinct({ c: "exercise_id" }).first())?.c || 0);
  const correct = Number((await answers().where("is_correct", true).countDistinct({ c: "exercise_id" }).first())?.c || 0);
  const pts = await answers().sum({ e: "points_earned", p: "points_possible" }).first();
  const patch = {
    total_exercises: total,
    exercises_attempted: attempted,
    exercises_correct: correct,
    total_points_earned: Number(pts?.e || 0),
    total_points_possible: Number(pts?.p || 0),
    score_percentage: Number(pts?.p) ? (Number(pts.e || 0) / Number(pts.p)) * 100 : null,
  };
  if (total > 0) {
    patch.completion_percentage = (attempted / total) * 100;
    if (patch.completion_percentage >= 100) {
      patch.status = "completed";
      if (!p.completed_at) patch.completed_at = now;
    }
  }
  await update("unit_progress", { id: p.id }, patch);
}

async function refreshBookProgress(studentId, bookId) {
  const now = new Date();
  let p = await findOne("book_progress", { student_id: studentId, book_id: bookId });
  if (!p) p = await insert("book_progress", { student_id: studentId, book_id: bookId, status: "in_progress", started_at: now });
  const totalUnits = Number((await db("units").where("book_id", bookId).count({ c: "*" }).first())?.c || 0);
  const ups = () => db("unit_progress").where({ student_id: studentId, book_id: bookId });
  const started = Number((await ups().whereIn("status", ["in_progress", "completed", "mastered"]).count({ c: "*" }).first())?.c || 0);
  const completed = Number((await ups().whereIn("status", ["completed", "mastered"]).count({ c: "*" }).first())?.c || 0);
  const s = await ups().sum({ te: "total_exercises", ea: "exercises_attempted", ec: "exercises_correct", pe: "total_points_earned", pp: "total_points_possible", ts: "time_spent_seconds" }).first();
  const patch = {
    total_units: totalUnits,
    units_started: started,
    units_completed: completed,
    total_exercises: Number(s?.te || 0),
    exercises_attempted: Number(s?.ea || 0),
    exercises_correct: Number(s?.ec || 0),
    total_points_earned: Number(s?.pe || 0),
    total_points_possible: Number(s?.pp || 0),
    overall_score_percentage: Number(s?.pp) ? (Number(s.pe || 0) / Number(s.pp)) * 100 : null,
    total_time_spent_seconds: Number(s?.ts || 0),
    last_accessed_at: now,
  };
  if (p.status === "not_started") patch.status = "in_progress";
  if (totalUnits > 0) {
    patch.completion_percentage = (completed / totalUnits) * 100;
    if (patch.completion_percentage >= 100) {
      patch.status = "completed";
      if (!p.completed_at) patch.completed_at = now;
    }
  }
  await update("book_progress", { id: p.id }, patch);
}

export default router;
