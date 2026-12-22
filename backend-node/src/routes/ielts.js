/** /ielts — IELTS mock tests: reading, listening and writing, with band scores. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, updateById } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner, isTeacher, requireRole, requireViewableUser } from "../lib/permissions.js";

const router = createRouter();
router.use(requireUser);

const STAFF = ["teacher", "school_teacher", "admin", "super_admin", "school_owner", "school_principal", "institution_admin"];
const EXAM_TYPES = ["reading", "listening", "writing", "full"];
const QUESTION_TYPES = ["mcq", "true_false", "tf", "matching", "fill_gap", "short_answer"];
const KEY_FIELDS = ["correct_answer", "explanation"];

/** Academic reading / listening raw score (out of 40) → band. */
function bandFromRaw(correct, total) {
  const raw = total ? Math.round((correct / total) * 40) : 0;
  const table = [[39, 9], [37, 8.5], [35, 8], [33, 7.5], [30, 7], [27, 6.5], [23, 6], [19, 5.5], [15, 5], [13, 4.5], [10, 4], [8, 3.5], [6, 3], [4, 2.5]];
  for (const [min, band] of table) if (raw >= min) return band;
  return raw > 0 ? 2 : 0;
}
/** Overall band: mean of the skills, rounded to the nearest half band. */
const overallBand = (bands) => (bands.length ? Math.round((bands.reduce((a, b) => a + b, 0) / bands.length) * 2) / 2 : null);

/** Exams belong to their creator's institution. */
async function loadExam(user, id) {
  const row = await db("ielts_exams as e").leftJoin("users as c", "c.id", "e.created_by_id").where("e.id", id).first("e.*", "c.institution_id as creator_institution");
  if (!row) throw notFound("Exam not found");
  if (!isPlatformOwner(user) && row.creator_institution != null && row.creator_institution !== user.institution_id) throw notFound("Exam not found");
  return hydrateAll("ielts_exams", [row]).map(({ creator_institution, ...e }) => e)[0];
}

function ensureEditor(user, exam) {
  requireRole(user, STAFF);
  if (isTeacher(user) && exam.created_by_id !== user.id) throw forbidden("You can only edit your own exams");
}

router.post("/exams", async (req, res) => {
  requireRole(req.user, STAFF);
  const d = validateBody(req.body, { title: "string", description: "string?", exam_type: "string?", subject_id: "int?", duration_minutes: "int?", passing_band_score: "numeric?" });
  const type = d.exam_type || "full";
  if (!EXAM_TYPES.includes(type)) throw validationError([["exam_type", `Input should be ${EXAM_TYPES.join(", ")}`, "enum"]]);
  if (d.subject_id && !(await findById("subjects", Number(d.subject_id)))) throw notFound("Subject not found");
  const exam = await insert("ielts_exams", {
    title: d.title, description: d.description ?? null, exam_type: type, subject_id: d.subject_id ?? null, created_by_id: req.user.id,
    duration_minutes: d.duration_minutes ?? 180, passing_band_score: d.passing_band_score != null ? Number(d.passing_band_score) : 6.5,
  });
  return status(res, 201, exam);
});

router.get("/exams", async (req) => {
  let q = db("ielts_exams as e").leftJoin("users as c", "c.id", "e.created_by_id").select("e.*");
  if (!isPlatformOwner(req.user)) q = q.where((b) => b.where("c.institution_id", req.user.institution_id).orWhereNull("c.institution_id"));
  if (req.user.role === "student") q = q.where("e.status", "published");
  return hydrateAll("ielts_exams", await q.orderBy("e.created_at", "desc"));
});

router.get("/exams/:examId", async (req) => {
  const exam = await loadExam(req.user, intParam(req.params.examId, "exam_id"));
  const student = req.user.role === "student";
  if (student && exam.status !== "published") throw forbidden("Exam not available");
  const hide = (q) => (student ? { ...q, ...Object.fromEntries(KEY_FIELDS.map((k) => [k, null])) } : q);

  const passages = hydrateAll("ielts_reading_passages", await db("ielts_reading_passages").where("exam_id", exam.id).orderBy("passage_number"));
  const rq = passages.length ? hydrateAll("ielts_reading_questions", await db("ielts_reading_questions").whereIn("passage_id", passages.map((p) => p.id)).orderBy("question_number")) : [];
  const sections = hydrateAll("ielts_listening_sections", await db("ielts_listening_sections").where("exam_id", exam.id).orderBy("section_number"));
  const lq = sections.length ? hydrateAll("ielts_listening_questions", await db("ielts_listening_questions").whereIn("section_id", sections.map((s) => s.id)).orderBy("question_number")) : [];
  const tasks = hydrateAll("ielts_writing_tasks", await db("ielts_writing_tasks").where("exam_id", exam.id).orderBy("task_number"));
  return {
    ...exam,
    reading_passages: passages.map((p) => ({ ...p, questions: rq.filter((q) => q.passage_id === p.id).map(hide) })),
    listening_sections: sections.map((s) => ({ ...s, transcript: student ? null : s.transcript, questions: lq.filter((q) => q.section_id === s.id).map(hide) })),
    writing_tasks: tasks,
  };
});

router.put("/exams/:examId/publish", async (req) => {
  const exam = await loadExam(req.user, intParam(req.params.examId, "exam_id"));
  ensureEditor(req.user, exam);
  return updateById("ielts_exams", exam.id, { status: "published", published_at: new Date() });
});

function parseQuestion(body) {
  const d = validateBody(body, { question_number: "int", question_text: "string", question_type: "string?", correct_answer: "string", points: "numeric?", explanation: "string?" });
  let type = d.question_type || "mcq";
  if (!QUESTION_TYPES.includes(type)) throw validationError([["question_type", `Input should be ${QUESTION_TYPES.join(", ")}`, "enum"]]);
  if (type === "tf") type = "true_false";
  return {
    question_number: Number(d.question_number), question_text: d.question_text, question_type: type,
    option_a: body.option_a ?? null, option_b: body.option_b ?? null, option_c: body.option_c ?? null, option_d: body.option_d ?? null,
    correct_answer: d.correct_answer, points: d.points != null ? Number(d.points) : 1, explanation: d.explanation ?? null,
  };
}

router.post("/exams/:examId/reading/passages", async (req, res) => {
  const exam = await loadExam(req.user, intParam(req.params.examId, "exam_id"));
  ensureEditor(req.user, exam);
  const d = validateBody(req.body, { passage_number: "int", title: "string", passage_text: "string", difficulty_level: "string?" });
  return status(res, 201, await insert("ielts_reading_passages", {
    exam_id: exam.id, passage_number: Number(d.passage_number), title: d.title, passage_text: d.passage_text,
    word_count: d.passage_text.split(/\s+/).filter(Boolean).length, difficulty_level: d.difficulty_level || "intermediate",
  }));
});

router.post("/reading/passages/:passageId/questions", async (req, res) => {
  const passage = await findById("ielts_reading_passages", intParam(req.params.passageId, "passage_id"));
  if (!passage) throw notFound("Passage not found");
  ensureEditor(req.user, await loadExam(req.user, passage.exam_id));
  return status(res, 201, await insert("ielts_reading_questions", { ...parseQuestion(req.body), passage_id: passage.id }));
});

router.post("/exams/:examId/listening/sections", async (req, res) => {
  const exam = await loadExam(req.user, intParam(req.params.examId, "exam_id"));
  ensureEditor(req.user, exam);
  const d = validateBody(req.body, { section_number: "int", title: "string", description: "string?", duration_seconds: "int?", transcript: "string?", difficulty_level: "string?", audio_url: "string?" });
  return status(res, 201, await insert("ielts_listening_sections", {
    exam_id: exam.id, section_number: Number(d.section_number), title: d.title, description: d.description ?? null,
    duration_seconds: d.duration_seconds ?? null, transcript: d.transcript ?? null, audio_url: d.audio_url ?? null, difficulty_level: d.difficulty_level || "intermediate",
  }));
});

router.post("/listening/sections/:sectionId/questions", async (req, res) => {
  const section = await findById("ielts_listening_sections", intParam(req.params.sectionId, "section_id"));
  if (!section) throw notFound("Section not found");
  ensureEditor(req.user, await loadExam(req.user, section.exam_id));
  return status(res, 201, await insert("ielts_listening_questions", { ...parseQuestion(req.body), section_id: section.id }));
});

router.post("/exams/:examId/writing/tasks", async (req, res) => {
  const exam = await loadExam(req.user, intParam(req.params.examId, "exam_id"));
  ensureEditor(req.user, exam);
  const p = { ...req.query, ...(req.body || {}) };
  const taskNumber = optInt(p.task_number);
  if (taskNumber == null || !p.title || !p.description) throw validationError([["task_number", "Field required", "missing"]]);
  const first = taskNumber === 1;
  return status(res, 201, await insert("ielts_writing_tasks", {
    exam_id: exam.id, task_number: taskNumber, title: p.title, description: p.description, task_instructions: p.task_instructions ?? null,
    word_count_min: first ? 150 : 250, word_count_max: first ? 250 : 400, time_limit_minutes: first ? 20 : 40,
  }));
});

router.post("/exams/:examId/start", async (req, res) => {
  requireRole(req.user, ["student"]);
  const exam = await loadExam(req.user, intParam(req.params.examId, "exam_id"));
  if (exam.status !== "published") throw forbidden("Exam is not available");
  const existing = await findOne("ielts_submissions", { exam_id: exam.id, student_id: req.user.id });
  if (existing) return status(res, 201, existing);
  return status(res, 201, await insert("ielts_submissions", { exam_id: exam.id, student_id: req.user.id, status: "in_progress", started_at: new Date() }));
});

async function ownOpenSubmission(req) {
  requireRole(req.user, ["student"]);
  const sub = await findById("ielts_submissions", intParam(req.params.submissionId, "submission_id"));
  if (!sub || sub.student_id !== req.user.id) throw forbidden("Not your submission");
  if (sub.status !== "in_progress") throw badRequest("This exam has already been submitted");
  return sub;
}

/** Reading/listening answers are checked immediately; a re-answer replaces the earlier one. */
async function answer(req, kind) {
  const sub = await ownOpenSubmission(req);
  const d = validateBody(req.body, { question_id: "int", student_answer: "string" });
  const q = await findById(`ielts_${kind}_questions`, Number(d.question_id));
  if (!q) throw notFound("Question not found");
  const parent = await findById(kind === "reading" ? "ielts_reading_passages" : "ielts_listening_sections", kind === "reading" ? q.passage_id : q.section_id);
  if (!parent || parent.exam_id !== sub.exam_id) throw badRequest("Question does not belong to this exam");
  const isCorrect = d.student_answer.trim().toLowerCase() === String(q.correct_answer || "").trim().toLowerCase();
  const points = isCorrect ? q.points || 0 : 0;
  const table = `ielts_${kind}_answers`;
  const existing = await findOne(table, { submission_id: sub.id, question_id: q.id });
  const row = { student_answer: d.student_answer, is_correct: isCorrect, points_earned: points, answered_at: new Date() };
  if (existing) await update(table, { id: existing.id }, row);
  else await insert(table, { ...row, submission_id: sub.id, question_id: q.id });
  return { is_correct: isCorrect, points_earned: points };
}

router.post("/submissions/:submissionId/reading-answer", (req) => answer(req, "reading"));
router.post("/submissions/:submissionId/listening-answer", (req) => answer(req, "listening"));

async function sectionScore(sub, kind) {
  const parents = kind === "reading" ? "ielts_reading_passages" : "ielts_listening_sections";
  const fk = kind === "reading" ? "passage_id" : "section_id";
  const total = Number(
    (await db(`ielts_${kind}_questions`).whereIn(fk, db(parents).where("exam_id", sub.exam_id).select("id")).count({ c: "*" }).first())?.c || 0
  );
  const answers = hydrateAll(`ielts_${kind}_answers`, await db(`ielts_${kind}_answers`).where("submission_id", sub.id));
  const correct = answers.filter((a) => a.is_correct).length;
  return { total, correct, score: answers.reduce((s, a) => s + (a.points_earned || 0), 0) };
}

/** Finish the test: reading/listening bands now, overall once writing is graded. */
router.post("/submissions/:submissionId/finish", async (req) => {
  const sub = await ownOpenSubmission(req);
  const r = await sectionScore(sub, "reading");
  const l = await sectionScore(sub, "listening");
  const patch = { submitted_at: new Date(), status: "submitted" };
  const bands = [];
  if (r.total) {
    const band = bandFromRaw(r.correct, r.total);
    Object.assign(patch, { reading_score: r.score, reading_correct: r.correct, reading_band: String(band), status: "reading_graded" });
    bands.push(band);
  }
  if (l.total) {
    const band = bandFromRaw(l.correct, l.total);
    Object.assign(patch, { listening_score: l.score, listening_correct: l.correct, listening_band: String(band), status: "listening_graded" });
    bands.push(band);
  }
  const hasWriting = Number((await db("ielts_writing_tasks").where("exam_id", sub.exam_id).count({ c: "*" }).first())?.c || 0) > 0;
  if (!hasWriting && bands.length) Object.assign(patch, { overall_band_score: overallBand(bands), status: "fully_graded", graded_at: new Date() });
  return updateById("ielts_submissions", sub.id, patch);
});

router.post("/submissions/:submissionId/writing-submit", async (req, res) => {
  requireRole(req.user, ["student"]);
  const d = validateBody(req.body, { task_id: "int", written_text: "string" });
  const task = await findById("ielts_writing_tasks", Number(d.task_id));
  if (!task) throw notFound("Task not found");
  const sub = await findById("ielts_submissions", intParam(req.params.submissionId, "submission_id"));
  if (!sub || sub.student_id !== req.user.id || sub.exam_id !== task.exam_id) throw forbidden("Not your submission");
  return status(res, 201, await insert("ielts_writing_submissions", {
    task_id: task.id, student_id: req.user.id, written_text: d.written_text, word_count: d.written_text.split(/\s+/).filter(Boolean).length, submitted_at: new Date(),
  }));
});

/** Grade one writing answer; when every task is graded the overall band is completed. */
router.put("/writing/:submissionId/grade", async (req) => {
  requireRole(req.user, STAFF);
  const ws = await findById("ielts_writing_submissions", intParam(req.params.submissionId, "submission_id"));
  if (!ws) throw notFound("Submission not found");
  const task = await findById("ielts_writing_tasks", ws.task_id);
  ensureEditor(req.user, await loadExam(req.user, task.exam_id));
  const d = validateBody(req.body, { band_score: "numeric" });
  const band = Number(d.band_score);
  if (band < 0 || band > 9) throw badRequest("Band score must be between 0 and 9");
  const patch = { band_score: band, graded_at: new Date() };
  for (const k of ["grammatical_accuracy_score", "vocabulary_score", "task_response_score", "coherence_cohesion_score"]) if (req.body[k] != null) patch[k] = Number(req.body[k]);
  for (const k of ["teacher_feedback", "grammar_comments", "vocabulary_comments", "task_response_comments", "coherence_comments"]) if (req.body[k] !== undefined) patch[k] = req.body[k];
  await update("ielts_writing_submissions", { id: ws.id }, patch);

  const sub = await findOne("ielts_submissions", { exam_id: task.exam_id, student_id: ws.student_id });
  if (sub) {
    const tasks = hydrateAll("ielts_writing_tasks", await db("ielts_writing_tasks").where("exam_id", task.exam_id));
    const graded = hydrateAll("ielts_writing_submissions", await db("ielts_writing_submissions").where("student_id", ws.student_id).whereIn("task_id", tasks.map((t) => t.id)).whereNotNull("band_score").orderBy("id"));
    const byTask = new Map(graded.map((g) => [g.task_id, g.band_score]));
    const t1 = tasks.find((t) => t.task_number === 1);
    const t2 = tasks.find((t) => t.task_number === 2);
    const sp = { writing_task1_band: t1 && byTask.has(t1.id) ? String(byTask.get(t1.id)) : sub.writing_task1_band, writing_task2_band: t2 && byTask.has(t2.id) ? String(byTask.get(t2.id)) : sub.writing_task2_band };
    if (tasks.every((t) => byTask.has(t.id))) {
      // Task 2 counts twice as much as Task 1
      const writing = t1 && t2 ? Math.round(((byTask.get(t1.id) + 2 * byTask.get(t2.id)) / 3) * 2) / 2 : overallBand([...byTask.values()]);
      sp.writing_overall_band = String(writing);
      const bands = [sub.reading_band, sub.listening_band].filter((b) => b != null).map(Number).concat([writing]);
      if (sub.status !== "in_progress") Object.assign(sp, { overall_band_score: overallBand(bands), status: "fully_graded", graded_at: new Date() });
      else sp.status = "writing_graded";
    }
    await update("ielts_submissions", { id: sub.id }, sp);
  }
  return { status: "success", band_score: band };
});

router.get("/student/:studentId/performance", async (req) => {
  const id = intParam(req.params.studentId, "student_id");
  if (req.user.role === "student" && req.user.id !== id) throw forbidden("Cannot view other students' performance");
  await requireViewableUser(req.user, id);
  const subs = hydrateAll("ielts_submissions", await db("ielts_submissions").where({ student_id: id, status: "fully_graded" }).orderBy("graded_at"));
  if (!subs.length) return { student_id: id, total_exams_taken: 0, average_overall_band: null, best_overall_band: null, latest_band_score: null };
  const bands = subs.map((s) => s.overall_band_score).filter((b) => b != null).map(Number);
  return {
    student_id: id,
    total_exams_taken: subs.length,
    average_overall_band: bands.length ? bands.reduce((a, b) => a + b, 0) / bands.length : null,
    best_overall_band: bands.length ? Math.max(...bands) : null,
    latest_band_score: subs[subs.length - 1].overall_band_score ?? null,
  };
});

export default router;
