/** /exams — exams, questions, student submissions, auto-grading and review. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrate, hydrateAll, insert, insertMany, update, updateById, remove, enumValue, transaction } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optFloat, optInt, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { logger } from "../lib/logger.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner, isAdminOrHigher, isTeacher, isStudent, requireViewableUser } from "../lib/permissions.js";
import { saveUpload, uploader, extOf, safeFilename } from "../lib/storage.js";
import { extractText, parseExamText } from "../services/documents.js";
import { importJsonTest } from "../services/jsonTestImporter.js";
import { similarity } from "../lib/text.js";

const router = createRouter();
router.use(requireUser);

const EXAM_STATUSES = ["draft", "published", "in_progress", "completed", "archived"];
const QUESTION_TYPES = ["multiple_choice", "true_false", "short_answer", "essay", "gap_filling", "matching", "ordering", "diagram_labeling"];
const ANSWER_KEY_FIELDS = ["correct_answer", "correct_matches", "correct_sequence", "explanation"];

const EXAM_FIELDS = [
  "id", "title", "description", "subject_id", "group_id", "total_points", "duration_minutes", "passing_score",
  "auto_grade", "show_answers", "start_date", "end_date", "is_file_based", "file_path", "file_name", "status",
  "created_by_id", "created_at", "updated_at", "published_at",
];
const QUESTION_FIELDS = [
  "id", "exam_id", "question_text", "question_type", "points", "sequence_order", "option_a", "option_b", "option_c",
  "option_d", "correct_answer", "explanation", "input_mode", "reference_passage_id", "gaps", "left_items", "right_items",
  "correct_matches", "items_to_order", "correct_sequence", "diagram_image_url", "label_points", "requires_teacher_grading",
  "allow_multiple_answers", "created_at",
];
const QUESTION_INPUT = QUESTION_FIELDS.filter((f) => !["id", "exam_id", "created_at"].includes(f));
const SUBMISSION_FIELDS = [
  "id", "exam_id", "student_id", "started_at", "submitted_at", "graded_at", "total_score", "score_obtained",
  "percentage", "is_passed", "status", "response_text", "warning_count", "tab_switch_count", "admin_feedback",
];
const ANSWER_FIELDS = ["id", "question_id", "answer_text", "is_correct", "points_earned"];

const examOut = (e) => pick(e, EXAM_FIELDS, { status: "draft", auto_grade: true, show_answers: false, is_file_based: false });

// ───────────────────────── access rules ─────────────────────────

/** Exams are visible within their institution; global exams (no institution) to everyone. */
function ensureInScope(exam, user) {
  if (isPlatformOwner(user) || exam.institution_id == null) return;
  if (exam.institution_id !== user.institution_id) throw forbidden("Access denied to this exam");
}

/** Creator, or an admin of the exam's own institution. */
function ensureCanManage(exam, user) {
  if (isPlatformOwner(user) || exam.created_by_id === user.id) return;
  if (isAdminOrHigher(user) && exam.institution_id != null && exam.institution_id === user.institution_id) return;
  throw forbidden("Not authorized");
}

function ensureCanGrade(exam, user) {
  if (!(isAdminOrHigher(user) || isTeacher(user) || isPlatformOwner(user))) throw forbidden("Not authorized");
  ensureInScope(exam, user);
  if (exam.institution_id == null && exam.created_by_id !== user.id && !isPlatformOwner(user)) throw forbidden("Not authorized");
}

const staffOnly = (user, message) => {
  if (!(isTeacher(user) || isAdminOrHigher(user))) throw forbidden(message);
};

async function loadExam(id) {
  const exam = await findById("exams", id);
  if (!exam) throw notFound("Exam not found");
  return exam;
}

async function loadSubmission(id) {
  const s = await findById("exam_submissions", id);
  if (!s) throw notFound("Submission not found");
  return s;
}

const parseCustom = (exam) => {
  if (!exam.custom_data) return null;
  try {
    return typeof exam.custom_data === "string" ? JSON.parse(exam.custom_data) : exam.custom_data;
  } catch {
    return null;
  }
};

async function questionCounts(examIds) {
  if (!examIds.length) return new Map();
  const rows = await db("exam_questions").whereIn("exam_id", examIds).groupBy("exam_id").select("exam_id").count({ c: "*" });
  return new Map(rows.map((r) => [r.exam_id, Number(r.c)]));
}

async function withCounts(exams) {
  const counts = await questionCounts(exams.map((e) => e.id));
  return exams.map((e) => ({ ...examOut(e), question_count: counts.get(e.id) || 0 }));
}

async function submissionOut(sub) {
  const answers = hydrateAll("exam_answers", await db("exam_answers").where("submission_id", sub.id).orderBy("id"));
  return {
    ...pick(sub, SUBMISSION_FIELDS, { status: "in_progress", warning_count: 0, tab_switch_count: 0 }),
    answers: answers.map((a) => pick(a, ANSWER_FIELDS)),
  };
}

async function submissionsOut(subs) {
  if (!subs.length) return [];
  const answers = hydrateAll("exam_answers", await db("exam_answers").whereIn("submission_id", subs.map((s) => s.id)).orderBy("id"));
  return subs.map((s) => ({
    ...pick(s, SUBMISSION_FIELDS, { status: "in_progress", warning_count: 0, tab_switch_count: 0 }),
    answers: answers.filter((a) => a.submission_id === s.id).map((a) => pick(a, ANSWER_FIELDS)),
  }));
}

// ───────────────────────── grading ─────────────────────────

/**
 * Exact match (case-insensitive) or a listed variant → full marks;
 * ≥90% similar to the key → half marks (is_correct = null).
 */
async function autoGrade(sub, exam, trx = db) {
  const questions = new Map(hydrateAll("exam_questions", await trx("exam_questions").where("exam_id", exam.id)).map((q) => [q.id, q]));
  const answers = hydrateAll("exam_answers", await trx("exam_answers").where("submission_id", sub.id));
  let total = 0;
  let earned = 0;
  for (const a of answers) {
    const q = questions.get(a.question_id);
    if (!q) continue;
    total += q.points || 0;
    if (!a.answer_text) {
      await update("exam_answers", { id: a.id }, { is_correct: false, points_earned: 0 }, trx);
      continue;
    }
    let extra = {};
    try {
      extra = q.additional_data ? JSON.parse(q.additional_data) : {};
    } catch {
      extra = {};
    }
    const given = String(a.answer_text).trim().toLowerCase();
    const key = q.correct_answer ? String(q.correct_answer).trim().toLowerCase() : "";
    let correct = false;
    let points = 0;
    const inList = (list) => Array.isArray(list) && list.map((v) => String(v).trim().toLowerCase()).includes(given);
    if (given === key) correct = true;
    else if ("acceptableVariants" in extra) correct = inList(extra.acceptableVariants);
    else if ("multipleCorrect" in extra) correct = inList(extra.multipleCorrect);
    if (correct) points = q.points;
    else if (key && similarity(given, key) >= 0.9) {
      correct = null; // partial credit
      points = q.points * 0.5;
    }
    earned += points;
    await update("exam_answers", { id: a.id }, { is_correct: correct, points_earned: points }, trx);
  }
  const percentage = total > 0 ? (earned / total) * 100 : 0;
  const now = new Date();
  await update(
    "exam_submissions",
    { id: sub.id },
    {
      score_obtained: earned,
      total_score: total,
      percentage,
      is_passed: percentage >= (exam.passing_score ?? 50),
      status: "graded",
      graded_at: now,
      submitted_to_admin: true,
      admin_notified_at: now,
    },
    trx
  );
}

/** Close a submission whose time ran out (2 minutes grace); true when it did. */
async function expireIfOverdue(sub, exam) {
  if (sub.status !== "in_progress" || !exam.duration_minutes || !sub.started_at) return false;
  const elapsed = (Date.now() - new Date(sub.started_at).getTime()) / 60000;
  if (elapsed <= exam.duration_minutes + 2) return false;
  await update("exam_submissions", { id: sub.id }, { submitted_at: new Date(), status: "submitted" });
  if (exam.auto_grade && !exam.is_file_based) await autoGrade(sub, exam);
  return true;
}

// ───────────────────────── imported sets ─────────────────────────

function importedQuery(user) {
  let q = db("exams").where("is_imported", true);
  if (!isPlatformOwner(user)) q = q.where("institution_id", user.institution_id);
  return q;
}

router.get("/imported", async (req) => {
  const exams = hydrateAll("exams", await importedQuery(req.user));
  const unit = optInt(req.query.unit);
  const setNum = optInt(req.query.set_num);
  const filtered = exams.filter((e) => {
    const c = parseCustom(e);
    if (!c) return false;
    if (req.query.level && c.level !== req.query.level) return false;
    if (unit != null && c.unit !== unit) return false;
    if (setNum != null && c.set !== setNum) return false;
    if (req.query.variant && c.variant !== req.query.variant) return false;
    return true;
  });
  return withCounts(filtered);
});

router.get("/imported/hierarchy", async (req) => {
  const exams = hydrateAll("exams", await importedQuery(req.user));
  const counts = await questionCounts(exams.map((e) => e.id));
  const units = new Map();
  for (const e of exams) {
    const c = parseCustom(e);
    if (!c || c.unit == null || c.set == null) continue;
    if (!units.has(c.unit)) units.set(c.unit, new Map());
    const sets = units.get(c.unit);
    if (!sets.has(c.set)) sets.set(c.set, []);
    sets.get(c.set).push({
      variant: c.variant || "Standard",
      exam_id: e.id,
      title: e.title,
      status: e.status,
      question_count: counts.get(e.id) || 0,
      test_type: c.testType ?? null,
      total_marks: c.totalMarks ?? null,
      estimated_time: c.estimatedTime ?? null,
      source: c.source ?? null,
    });
  }
  const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return [...units.keys()].sort(byKey).map((unit) => ({
    unit,
    sets: [...units.get(unit).keys()].sort(byKey).map((set_num) => ({
      set_num,
      variants: units.get(unit).get(set_num).sort((a, b) => byKey(a.variant, b.variant)),
    })),
  }));
});

/** Copy every imported exam of Unit/Set into a group as drafts. */
router.post("/assign-set", async (req) => {
  staffOnly(req.user, "Only teachers and admins can assign sets");
  const p = { ...req.query, ...(req.body || {}) };
  const groupId = optInt(p.group_id);
  const unit = optInt(p.unit);
  const setNumber = optInt(p.set_number);
  for (const [k, v] of [["group_id", groupId], ["unit", unit], ["set_number", setNumber]]) {
    if (v == null) {
      const err = validationError([[k, "Field required", "missing"]]);
      err.detail[0].loc[0] = "query";
      throw err;
    }
  }
  const group = await findById("groups", groupId);
  if (!group || (!isPlatformOwner(req.user) && group.institution_id !== req.user.institution_id)) throw notFound("Group not found");

  const candidates = hydrateAll(
    "exams",
    await db("exams")
      .where("is_imported", true)
      .whereNull("group_id")
      .where((b) => b.where("institution_id", req.user.institution_id).orWhereNull("institution_id"))
  );
  const toAssign = candidates.filter((e) => {
    const c = parseCustom(e);
    return c && Number(c.unit ?? -1) === unit && Number(c.set ?? 1) === setNumber;
  });
  if (!toAssign.length) throw notFound(`No exams found for Unit ${unit} Set ${setNumber}`);

  const created = await transaction(async (trx) => {
    const out = [];
    for (const src of toAssign) {
      const copy = await insert(
        "exams",
        {
          title: src.title, description: src.description, subject_id: src.subject_id, group_id: groupId,
          created_by_id: req.user.id, institution_id: req.user.institution_id, total_points: src.total_points,
          duration_minutes: src.duration_minutes, passing_score: src.passing_score, auto_grade: src.auto_grade,
          show_answers: src.show_answers, start_date: p.start_date || null, end_date: p.due_date || null,
          status: "draft", is_imported: true, custom_data: src.custom_data,
        },
        trx
      );
      const qs = hydrateAll("exam_questions", await trx("exam_questions").where("exam_id", src.id).orderBy("sequence_order"));
      await insertMany(
        "exam_questions",
        qs.map(({ id, exam_id, created_at, ...rest }) => ({ ...rest, exam_id: copy.id })),
        trx
      );
      out.push({ id: copy.id, title: copy.title });
    }
    return out;
  });
  return { message: `Assigned ${created.length} exams to group`, exams: created };
});

/** Published exams for the student, grouped Unit → Set, with their own status/score. */
router.get("/student/grouped", async (req) => {
  if (!(isStudent(req.user) || isAdminOrHigher(req.user))) throw forbidden("Only students and admins can access this");
  let q = db("exams").where("status", "published");
  if (!isPlatformOwner(req.user)) q = q.where("institution_id", req.user.institution_id);
  const exams = hydrateAll("exams", await q);
  const subs = new Map(
    hydrateAll("exam_submissions", await db("exam_submissions").where("student_id", req.user.id).whereIn("exam_id", exams.map((e) => e.id).concat([0]))).map((s) => [s.exam_id, s])
  );

  const units = new Map();
  const others = [];
  for (const e of exams) {
    const c = parseCustom(e);
    const unitNum = c && c.unit != null ? parseInt(c.unit, 10) : NaN;
    let setNum = c ? parseInt(c.set ?? 1, 10) : NaN;
    if (!Number.isFinite(unitNum) || !Number.isFinite(setNum)) {
      others.push({ id: e.id, title: e.title, status: "pending", created_at: e.created_at });
      continue;
    }
    // Legacy imports stored set 1 for every test; the title tells them apart
    if (setNum === 1 && e.title) {
      const t = e.title.toLowerCase();
      if (t.includes("short test 2") || t.includes("progress test b")) setNum = 2;
    }
    const sub = subs.get(e.id);
    if (!units.has(unitNum)) units.set(unitNum, new Map());
    const sets = units.get(unitNum);
    if (!sets.has(setNum)) sets.set(setNum, []);
    sets.get(setNum).push({
      id: e.id,
      title: e.title,
      type: c.testType || "unknown",
      variant: c.variant || "",
      status: sub ? sub.status : "pending",
      score: sub?.status === "graded" ? sub.percentage : null,
      total_points: e.total_points,
      duration_minutes: e.duration_minutes,
    });
  }
  const typeOrder = { short: 0, progress: 1, cumulative: 2 };
  const variantOrder = { A: 0, B: 1, "": 2 };
  const grouped = [...units.keys()].sort((a, b) => a - b).map((unitNum) => ({
    unit_number: unitNum,
    sets: [...units.get(unitNum).keys()].sort((a, b) => a - b).map((setNum) => {
      const tests = units.get(unitNum).get(setNum).sort(
        (a, b) => (typeOrder[a.type] ?? 99) - (typeOrder[b.type] ?? 99) || (variantOrder[a.variant] ?? 99) - (variantOrder[b.variant] ?? 99)
      );
      const done = tests.filter((t) => ["graded", "submitted"].includes(t.status)).length;
      return {
        set_number: setNum,
        status: done === tests.length && tests.length ? "completed" : done ? "in_progress" : "pending",
        completed_count: done,
        total_count: tests.length,
        tests,
      };
    }),
  }));
  return { grouped_exams: grouped, other_exams: others };
});

// ───────────────────────── exam CRUD ─────────────────────────

function parseExamInput(body) {
  const d = validateBody(body, {
    title: "string", description: "string?", subject_id: "int", group_id: "int?", total_points: "numeric?",
    duration_minutes: "int?", passing_score: "numeric?", auto_grade: "bool?", show_answers: "bool?",
    start_date: "string?", end_date: "string?", is_file_based: "bool?", file_path: "string?", file_name: "string?",
  });
  const passing = d.passing_score != null ? Number(d.passing_score) : 50;
  if (passing < 0 || passing > 100) throw validationError([["passing_score", "Input should be between 0 and 100", "less_than_equal"]]);
  return {
    title: d.title,
    description: d.description ?? null,
    subject_id: Number(d.subject_id),
    group_id: d.group_id != null ? Number(d.group_id) : null,
    total_points: d.total_points != null ? Number(d.total_points) : 100,
    duration_minutes: d.duration_minutes != null ? Number(d.duration_minutes) : null,
    passing_score: passing,
    auto_grade: d.auto_grade ?? true,
    show_answers: d.show_answers ?? false,
    start_date: d.start_date || null,
    end_date: d.end_date || null,
    is_file_based: d.is_file_based ?? false,
    file_path: d.file_path ?? null,
    file_name: d.file_name ?? null,
  };
}

router.post("", async (req, res) => {
  staffOnly(req.user, "Only teachers and admins can create exams");
  const data = parseExamInput(req.body);
  if (!(await findById("subjects", data.subject_id))) throw notFound("Subject not found");
  if (data.group_id) {
    const group = await findById("groups", data.group_id);
    if (!group || (!isPlatformOwner(req.user) && group.institution_id !== req.user.institution_id)) throw notFound("Group not found");
  }
  const exam = await insert("exams", { ...data, created_by_id: req.user.id, institution_id: req.user.institution_id, status: "draft" });
  return status(res, 201, examOut(exam));
});

router.post("/extract-questions", uploader({ maxMb: 25 }).single("file"), async (req) => {
  staffOnly(req.user, "Only teachers can upload files");
  if (!req.file) throw validationError([["file", "Field required", "missing"]]);
  if (![".pdf", ".docx", ".doc", ".txt"].includes(extOf(req.file.originalname))) throw badRequest("Supported formats: PDF, DOCX, TXT");
  return parseExamText(await extractText(req.file.buffer, req.file.originalname));
});

router.post("/analyze-content", uploader({ maxMb: 25 }).single("file"), async (req) => {
  staffOnly(req.user, "Only teachers can analyze content");
  if (!req.file) throw validationError([["file", "Field required", "missing"]]);
  const text = await extractText(req.file.buffer, req.file.originalname);
  const questions = parseExamText(text);
  return {
    metadata: { filename: req.file.originalname, total_questions: questions.length, word_count: text.split(/\s+/).filter(Boolean).length },
    passages: [],
    questions,
    answer_key: {},
  };
});

router.post("/import-json", uploader({ maxMb: 10 }).single("file"), async (req, res) => {
  staffOnly(req.user, "Only teachers and admins can import tests");
  const subjectId = optInt(req.query.subject_id ?? req.body?.subject_id);
  if (!subjectId) throw badRequest("subject_id is required");
  if (!(await findById("subjects", subjectId))) throw notFound("Subject not found");
  if (!req.file || !req.file.originalname.endsWith(".json")) throw badRequest("Only JSON files are supported");
  let data;
  try {
    data = JSON.parse(req.file.buffer.toString("utf8"));
  } catch {
    throw badRequest("Invalid JSON file");
  }
  const exam = await importJsonTest(data, {
    subjectId,
    institutionId: req.user.institution_id,
    createdById: req.user.id,
    groupId: optInt(req.query.group_id ?? req.body?.group_id),
  });
  return status(res, 201, examOut(exam));
});

router.get("", async (req) => {
  const u = req.user;
  let q = db("exams");
  if (!isPlatformOwner(u)) q = q.where("institution_id", u.institution_id);
  const subjectId = optInt(req.query.subject_id);
  if (subjectId) q = q.where("subject_id", subjectId);
  if (req.query.status_filter && EXAM_STATUSES.includes(req.query.status_filter)) q = q.where("status", req.query.status_filter);
  if (isTeacher(u)) {
    const teaching = db("groups").where("teacher_id", u.id).select("id");
    q = q.where((b) => b.where("created_by_id", u.id).orWhereIn("group_id", teaching));
  }
  if (isStudent(u)) {
    const mine = db("group_students").where("student_id", u.id).select("group_id");
    q = q.where("status", "published").where((b) => b.whereNull("group_id").orWhereIn("group_id", mine));
  }
  return withCounts(hydrateAll("exams", await q.orderBy("created_at", "desc")));
});

router.get("/dashboard", async (req) => {
  if (!isStudent(req.user)) throw forbidden("Only students can access this");
  const published = () => db("exams").where({ status: "published", institution_id: req.user.institution_id });
  const total = Number((await published().count({ c: "*" }).first())?.c || 0);
  const graded = hydrateAll("exam_submissions", await db("exam_submissions").where({ student_id: req.user.id, status: "graded" }));
  const recent = hydrateAll("exams", await published().orderBy("created_at", "desc").limit(5));
  return {
    total_exams: total,
    completed_exams: graded.length,
    pending_exams: total - graded.length,
    average_score: graded.length ? graded.reduce((s, x) => s + (x.percentage || 0), 0) / graded.length : 0,
    recent_exams: await withCounts(recent),
    performance_by_subject: [],
  };
});

router.get("/admin/pending-submissions", async (req) => {
  if (!isAdminOrHigher(req.user)) throw forbidden("Only admins can access this");
  let q = db("exam_submissions as s")
    .join("exams as e", "e.id", "s.exam_id")
    .where("s.submitted_to_admin", true)
    .whereIn("s.status", ["graded", "submitted"])
    .select("s.*");
  if (!isPlatformOwner(req.user)) q = q.where("e.institution_id", req.user.institution_id);
  return submissionsOut(hydrateAll("exam_submissions", await q.orderBy("s.submitted_at", "desc")));
});

router.get("/student/:studentId/submissions", async (req) => {
  const studentId = intParam(req.params.studentId, "student_id");
  if (studentId !== req.user.id && !(isAdminOrHigher(req.user) || isTeacher(req.user))) throw forbidden("Not authorized");
  await requireViewableUser(req.user, studentId);
  let q = db("exam_submissions as s").join("exams as e", "e.id", "s.exam_id").where("s.student_id", studentId).select("s.*");
  if (studentId !== req.user.id && !isPlatformOwner(req.user)) q = q.where((b) => b.where("e.institution_id", req.user.institution_id).orWhereNull("e.institution_id"));
  return submissionsOut(hydrateAll("exam_submissions", await q.orderBy("s.id", "desc")));
});

router.get("/student/:studentId/performance", async (req) => {
  const studentId = intParam(req.params.studentId, "student_id");
  if (studentId !== req.user.id && !(isAdminOrHigher(req.user) || isTeacher(req.user))) throw forbidden("Not authorized");
  await requireViewableUser(req.user, studentId);
  const subs = hydrateAll("exam_submissions", await db("exam_submissions").where({ student_id: studentId, status: "graded" }));
  if (!subs.length) return { total_exams: 0, average_score: 0, exams_passed: 0, exams_failed: 0 };
  const scores = subs.map((s) => s.percentage).filter((p) => p != null);
  const passed = subs.filter((s) => s.is_passed).length;
  return {
    total_exams: subs.length,
    average_score: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0,
    exams_passed: passed,
    exams_failed: subs.length - passed,
    best_score: scores.length ? Math.max(...scores) : 0,
    worst_score: scores.length ? Math.min(...scores) : 0,
  };
});

router.get("/submissions/:submissionId", async (req) => {
  const sub = await loadSubmission(intParam(req.params.submissionId, "submission_id"));
  if (req.user.id !== sub.student_id) ensureCanGrade(await loadExam(sub.exam_id), req.user);
  return submissionOut(sub);
});

/** Manual grade / override. */
router.put("/submissions/:submissionId/grade", async (req) => {
  const sub = await loadSubmission(intParam(req.params.submissionId, "submission_id"));
  const exam = await loadExam(sub.exam_id);
  ensureCanGrade(exam, req.user);
  const earned = optFloat(req.query.earned_points ?? req.body?.earned_points);
  if (earned == null) {
    const err = validationError([["earned_points", "Field required", "missing"]]);
    err.detail[0].loc[0] = "query";
    throw err;
  }
  if (earned < 0 || (sub.total_score && earned > sub.total_score)) throw badRequest("Invalid score");
  const percentage = sub.total_score > 0 ? (earned / sub.total_score) * 100 : 0;
  const feedback = req.query.feedback ?? req.body?.feedback;
  await update("exam_submissions", { id: sub.id }, {
    score_obtained: earned,
    percentage,
    is_passed: percentage >= (exam.passing_score ?? 50),
    status: "graded",
    graded_at: new Date(),
    ...(feedback ? { admin_feedback: feedback } : {}),
  });
  return { status: "Graded successfully", score: earned };
});

router.delete("/questions/:questionId", async (req, res) => {
  const q = await findById("exam_questions", intParam(req.params.questionId, "question_id"));
  if (!q) throw notFound("Question not found");
  ensureCanManage(await loadExam(q.exam_id), req.user);
  await remove("exam_answers", { question_id: q.id });
  await remove("exam_questions", { id: q.id });
  res.status(204).end();
});

router.get("/:examId", async (req) => {
  const exam = await loadExam(intParam(req.params.examId, "exam_id"));
  ensureInScope(exam, req.user);
  const questions = hydrateAll("exam_questions", await db("exam_questions").where("exam_id", exam.id).orderBy([{ column: "sequence_order" }, { column: "id" }])).map((q) =>
    pick(q, QUESTION_FIELDS, { requires_teacher_grading: false, allow_multiple_answers: false })
  );
  if (isStudent(req.user)) {
    if (exam.status !== "published") throw forbidden("This exam is not available yet");
    const finished = await db("exam_submissions").where({ exam_id: exam.id, student_id: req.user.id }).whereNot("status", "in_progress").first("id");
    // The answer key is only revealed after finishing, when the exam allows it
    if (!(exam.show_answers && finished)) for (const q of questions) for (const f of ANSWER_KEY_FIELDS) q[f] = null;
  }
  return { ...examOut(exam), questions };
});

router.put("/:examId", async (req) => {
  const exam = await loadExam(intParam(req.params.examId, "exam_id"));
  ensureCanManage(exam, req.user);
  const b = req.body || {};
  const patch = {};
  if (b.title) patch.title = b.title;
  if (b.description) patch.description = b.description;
  for (const k of ["total_points", "passing_score"]) if (b[k] != null) patch[k] = Number(b[k]);
  if (b.duration_minutes != null) patch.duration_minutes = optInt(b.duration_minutes);
  for (const k of ["auto_grade", "show_answers"]) if (b[k] != null) patch[k] = Boolean(b[k]);
  if (b.status) {
    if (!EXAM_STATUSES.includes(b.status)) throw validationError([["status", `Input should be ${EXAM_STATUSES.join(", ")}`, "enum"]]);
    patch.status = b.status;
    if (b.status === "published") patch.published_at = new Date();
  }
  return examOut(await updateById("exams", exam.id, patch));
});

router.delete("/:examId", async (req, res) => {
  const exam = await loadExam(intParam(req.params.examId, "exam_id"));
  ensureCanManage(exam, req.user);
  await transaction(async (trx) => {
    await trx("exam_answers").whereIn("submission_id", trx("exam_submissions").where("exam_id", exam.id).select("id")).del();
    await trx("exam_submissions").where("exam_id", exam.id).del();
    await trx("exam_questions").where("exam_id", exam.id).del();
    await trx("exams").where("id", exam.id).del();
  });
  res.status(204).end();
});

router.put("/:examId/publish", async (req) => {
  const exam = await loadExam(intParam(req.params.examId, "exam_id"));
  ensureCanManage(exam, req.user);
  return examOut(await updateById("exams", exam.id, { status: "published", published_at: new Date() }));
});

router.post("/:examId/upload-paper", uploader({ maxMb: 50 }).single("file"), async (req) => {
  staffOnly(req.user, "Only teachers and admins can upload exam papers");
  const exam = await loadExam(intParam(req.params.examId, "exam_id"));
  ensureCanManage(exam, req.user);
  if (!req.file) throw validationError([["file", "Field required", "missing"]]);
  const ext = extOf(req.file.originalname);
  if (![".pdf", ".doc", ".docx"].includes(ext)) throw badRequest("Only PDF and Word documents are allowed");
  const url = await saveUpload(req.file, "exam_papers", { filename: `exam_${exam.id}${ext}` });
  return examOut(await updateById("exams", exam.id, {
    file_path: url.startsWith("/") ? url.slice(1) : url,
    file_name: safeFilename(req.file.originalname),
    is_file_based: true,
  }));
});

router.post("/:examId/questions", async (req, res) => {
  const exam = await loadExam(intParam(req.params.examId, "exam_id"));
  ensureCanManage(exam, req.user);
  const d = validateBody(req.body, { question_text: "string", sequence_order: "int", points: "numeric?", question_type: "string?" });
  const type = d.question_type || "multiple_choice";
  if (!QUESTION_TYPES.includes(type)) throw validationError([["question_type", `Input should be ${QUESTION_TYPES.join(", ")}`, "enum"]]);
  const points = d.points != null ? Number(d.points) : 1;
  if (points < 0) throw validationError([["points", "Input should be greater than or equal to 0", "greater_than_equal"]]);
  const row = { exam_id: exam.id };
  for (const f of QUESTION_INPUT) if (req.body[f] !== undefined) row[f] = req.body[f];
  Object.assign(row, { question_type: type, points, sequence_order: Number(d.sequence_order) });
  for (const f of ["gaps", "left_items", "right_items", "correct_matches", "items_to_order", "correct_sequence", "label_points"]) {
    if (row[f] != null && typeof row[f] !== "string") row[f] = JSON.stringify(row[f]);
  }
  const q = await insert("exam_questions", row);
  return status(res, 201, { message: "Question added", id: q.id });
});

/** Student starts (or resumes) an exam; one blank answer row per question. */
router.post("/:examId/start-submission", async (req, res) => {
  if (!isStudent(req.user)) throw forbidden("Only students can submit exams");
  const exam = await loadExam(intParam(req.params.examId, "exam_id"));
  ensureInScope(exam, req.user);
  if (exam.status !== "published") throw badRequest("Exam is not available");

  const existing = await db("exam_submissions").where({ exam_id: exam.id, student_id: req.user.id }).whereNot("status", "graded").orderBy("id", "desc").first();
  if (existing) return status(res, 201, await submissionOut(hydrate("exam_submissions", existing)));

  const sub = await transaction(async (trx) => {
    const s = await insert("exam_submissions", { exam_id: exam.id, student_id: req.user.id, status: "in_progress", started_at: new Date() }, trx);
    const qs = await trx("exam_questions").where("exam_id", exam.id).select("id");
    await insertMany("exam_answers", qs.map((q) => ({ submission_id: s.id, question_id: q.id, answer_text: null })), trx);
    return s;
  });
  return status(res, 201, await submissionOut(sub));
});

async function ownOpenSubmission(req) {
  const sub = await loadSubmission(intParam(req.params.examId, "submission_id"));
  if (sub.student_id !== req.user.id) throw forbidden("Not authorized");
  if (sub.status !== "in_progress") throw badRequest("Cannot update submitted exam");
  const exam = await loadExam(sub.exam_id);
  if (await expireIfOverdue(sub, exam)) throw badRequest("Exam time has expired. Submissions are closed.");
  return sub;
}

router.post("/:examId/submit-answer", async (req) => {
  const sub = await ownOpenSubmission(req);
  const d = validateBody(req.body, { question_id: "int", answer_text: "any" });
  const questionId = Number(d.question_id);
  const text = d.answer_text == null ? null : typeof d.answer_text === "string" ? d.answer_text : JSON.stringify(d.answer_text);
  const existing = await findOne("exam_answers", { submission_id: sub.id, question_id: questionId });
  if (existing) await update("exam_answers", { id: existing.id }, { answer_text: text, answered_at: new Date() });
  else {
    const q = await findOne("exam_questions", { id: questionId, exam_id: sub.exam_id });
    if (!q) throw notFound("Question not found");
    await insert("exam_answers", { submission_id: sub.id, question_id: questionId, answer_text: text });
  }
  return { status: "Answer saved" };
});

router.put("/:examId/update-response", async (req) => {
  const sub = await ownOpenSubmission(req);
  if (req.body?.response_text != null) await update("exam_submissions", { id: sub.id }, { response_text: String(req.body.response_text) });
  return { status: "Response updated" };
});

/** Tab switches / warnings during the exam. */
router.post("/:examId/security-event", async (req) => {
  const sub = await loadSubmission(intParam(req.params.examId, "submission_id"));
  if (sub.student_id !== req.user.id) throw forbidden("Not authorized");
  const counts = () => ({ tab_switch_count: sub.tab_switch_count || 0, warning_count: sub.warning_count || 0 });
  if (sub.status !== "in_progress") return counts();
  const type = req.body?.event_type;
  if (type === "tab_switch") sub.tab_switch_count = (sub.tab_switch_count || 0) + 1;
  else if (type === "warning") sub.warning_count = (sub.warning_count || 0) + 1;
  await update("exam_submissions", { id: sub.id }, counts());
  return counts();
});

router.post("/:examId/submit", async (req) => {
  const sub = await loadSubmission(intParam(req.params.examId, "submission_id"));
  if (sub.student_id !== req.user.id) throw forbidden("Not authorized");
  if (sub.status !== "in_progress") {
    if (["submitted", "graded"].includes(sub.status)) return submissionOut(sub);
    throw badRequest("Exam already submitted");
  }
  const exam = await loadExam(sub.exam_id);
  await update("exam_submissions", { id: sub.id }, { submitted_at: new Date(), status: "submitted" });
  if (exam.auto_grade && !exam.is_file_based) await autoGrade(sub, exam);
  logger.info(`Exam ${exam.id} submitted by student ${req.user.id}`);
  return submissionOut(await loadSubmission(sub.id));
});

router.get("/:examId/submissions", async (req) => {
  if (!(isAdminOrHigher(req.user) || isTeacher(req.user) || isPlatformOwner(req.user))) throw forbidden("Not authorized");
  const exam = await loadExam(intParam(req.params.examId, "exam_id"));
  ensureInScope(exam, req.user);
  let subs = hydrateAll("exam_submissions", await db("exam_submissions").where("exam_id", exam.id).orderBy("id"));
  let changed = false;
  for (const s of subs) if (await expireIfOverdue(s, exam)) changed = true;
  if (changed) subs = hydrateAll("exam_submissions", await db("exam_submissions").where("exam_id", exam.id).orderBy("id"));
  return submissionsOut(subs);
});

router.post("/:examId/admin-feedback", async (req) => {
  if (!isAdminOrHigher(req.user)) throw forbidden("Only admins can add feedback");
  const sub = await loadSubmission(intParam(req.params.examId, "submission_id"));
  ensureInScope(await loadExam(sub.exam_id), req.user);
  const feedback = req.query.feedback ?? req.body?.feedback;
  if (!feedback) throw validationError([["feedback", "Field required", "missing"]]);
  await update("exam_submissions", { id: sub.id }, { admin_feedback: String(feedback), status: "reviewed" });
  return { status: "Feedback added" };
});

export default router;
