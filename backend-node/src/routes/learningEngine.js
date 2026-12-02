/** /learning-engine — self-paced path for individual learners (levels → modules → lessons), and /generate-distractors. */
import crypto from "node:crypto";
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, where } from "../db/index.js";
import { notFound, validationError } from "../lib/errors.js";
import { intParam, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";

export const learningEngine = createRouter();
learningEngine.use(requireUser);

const PROGRESS_FIELDS = ["id", "user_id", "lesson_id", "is_completed", "score", "time_spent_seconds", "started_at", "completed_at", "last_accessed_at"];
const RESULT_FIELDS = ["id", "user_id", "level_id", "module_id", "exam_type", "score", "passed", "taken_at"];
const ACTIVE = (t) => where(t, { is_active: true }).is_active;
const XP_PER_LEVEL = 1000;

learningEngine.get("/placement-test", async () => {
  const levels = hydrateAll("learning_levels", await db("learning_levels").where("is_active", ACTIVE("learning_levels")).orderBy("sequence_order"));
  return {
    exam_type: "placement",
    instructions: "Answer the questions to find the level that fits you best.",
    levels: levels.map((l) => pick(l, ["id", "name", "description", "sequence_order"])),
  };
});

async function saveExamResult(req, examType) {
  const d = validateBody(req.body, { exam_type: "string?", level_id: "int?", module_id: "int?", score: "numeric", passed: "bool" });
  const result = await insert("learning_exam_results", {
    user_id: req.user.id,
    level_id: d.level_id ?? null,
    module_id: d.module_id ?? null,
    exam_type: examType || d.exam_type || "module",
    score: Number(d.score),
    passed: Boolean(d.passed),
    taken_at: new Date(),
  });
  // Passing a level exam earns that level's certificate
  if (result.passed && d.level_id && result.exam_type === "level") {
    if (!(await findOne("learning_certificates", { user_id: req.user.id, level_id: Number(d.level_id) }))) {
      await insert("learning_certificates", { user_id: req.user.id, level_id: Number(d.level_id), certificate_url: `cert_${crypto.randomUUID()}`, issued_at: new Date() });
    }
  }
  return pick(result, RESULT_FIELDS);
}

learningEngine.post("/placement-test/submit", (req) => saveExamResult(req, "placement"));
learningEngine.post("/exam/submit", (req) => saveExamResult(req, null));

learningEngine.get("/lessons/:lessonId", async (req) => {
  const lesson = await findById("learning_lessons", intParam(req.params.lessonId, "lesson_id"));
  if (!lesson || !lesson.is_active) throw notFound("Lesson not found");
  const now = new Date();
  let p = await findOne("learning_lesson_progress", { user_id: req.user.id, lesson_id: lesson.id });
  if (!p) p = await insert("learning_lesson_progress", { user_id: req.user.id, lesson_id: lesson.id, started_at: now, last_accessed_at: now });
  else await update("learning_lesson_progress", { id: p.id }, { last_accessed_at: now });
  return { ...pick(lesson, ["id", "module_id", "title", "content", "sequence_order", "xp_reward", "is_active"]), progress: pick({ ...p, last_accessed_at: now.toISOString() }, PROGRESS_FIELDS) };
});

learningEngine.post("/progress/:lessonId", async (req) => {
  const lesson = await findById("learning_lessons", intParam(req.params.lessonId, "lesson_id"));
  if (!lesson) throw notFound("Lesson not found");
  const b = req.body || {};
  if (b.time_spent_seconds != null && !Number.isFinite(Number(b.time_spent_seconds))) throw validationError([["time_spent_seconds", "Input should be a valid integer", "int_type"]]);
  const now = new Date();
  let p = await findOne("learning_lesson_progress", { user_id: req.user.id, lesson_id: lesson.id });
  if (!p) p = await insert("learning_lesson_progress", { user_id: req.user.id, lesson_id: lesson.id, started_at: now });
  const completing = (b.is_completed ?? true) && !p.is_completed;
  const patch = {
    is_completed: Boolean(b.is_completed ?? true) || p.is_completed,
    score: b.score != null ? Number(b.score) : p.score,
    time_spent_seconds: (p.time_spent_seconds || 0) + Math.max(0, Math.trunc(Number(b.time_spent_seconds || 0))),
    last_accessed_at: now,
  };
  if (completing) patch.completed_at = now;
  await update("learning_lesson_progress", { id: p.id }, patch);
  // XP is granted once, when the lesson is first completed
  if (completing && lesson.xp_reward) {
    const xp = (req.user.xp || 0) + lesson.xp_reward;
    await update("users", { id: req.user.id }, { xp, level: Math.max(req.user.level || 1, Math.floor(xp / XP_PER_LEVEL) + 1), last_activity_date: now });
  }
  return pick(await findById("learning_lesson_progress", p.id), PROGRESS_FIELDS);
});

/** The learning tree with the user's completion of each lesson. */
learningEngine.get("/progress", async (req) => {
  const levels = hydrateAll("learning_levels", await db("learning_levels").where("is_active", ACTIVE("learning_levels")).orderBy("sequence_order"));
  const modules = hydrateAll("learning_modules", await db("learning_modules").where("is_active", ACTIVE("learning_modules")).orderBy("sequence_order"));
  const lessons = hydrateAll("learning_lessons", await db("learning_lessons").where("is_active", ACTIVE("learning_lessons")).orderBy("sequence_order"));
  const done = new Set(
    hydrateAll("learning_lesson_progress", await db("learning_lesson_progress").where("user_id", req.user.id)).filter((p) => p.is_completed).map((p) => p.lesson_id)
  );
  const certificates = hydrateAll("learning_certificates", await db("learning_certificates").where("user_id", req.user.id));
  const tree = levels.map((l) => {
    const mods = modules.filter((m) => m.level_id === l.id).map((m) => {
      const ls = lessons.filter((x) => x.module_id === m.id).map((x) => ({ id: x.id, title: x.title, xp_reward: x.xp_reward, is_completed: done.has(x.id) }));
      return { id: m.id, title: m.title, total_lessons: ls.length, completed_lessons: ls.filter((x) => x.is_completed).length, lessons: ls };
    });
    const total = mods.reduce((s, m) => s + m.total_lessons, 0);
    const completed = mods.reduce((s, m) => s + m.completed_lessons, 0);
    return { id: l.id, name: l.name, total_lessons: total, completed_lessons: completed, completion_percentage: total ? Math.round((completed / total) * 1000) / 10 : 0, modules: mods };
  });
  return { levels: tree, certificates: certificates.map((c) => pick(c, ["id", "level_id", "certificate_url", "issued_at"])) };
});

// ───────────────────────── /generate-distractors ─────────────────────────

export const distractors = createRouter();

const SUBSTITUTIONS = {
  one: ["two", "three", "first"],
  two: ["one", "three", "second"],
  first: ["second", "third", "last"],
  "18th": ["17th", "19th", "20th"],
  "19th": ["18th", "20th", "21st"],
  agricultural: ["industrial", "commercial", "urban"],
  industrial: ["agricultural", "commercial", "technological"],
  britain: ["France", "Germany", "America"],
  france: ["Britain", "Germany", "Spain"],
  oxygen: ["nitrogen", "carbon dioxide", "hydrogen"],
  photosynthesis: ["respiration", "transpiration", "germination"],
  chlorophyll: ["carotene", "xanthophyll", "anthocyanin"],
};

/** Plausible wrong answers for a gap-filling question. */
distractors.post("/generate-distractors", async (req) => {
  const d = validateBody(req.body, { correct_answer: "string", context: "string", question_text: "string", num_distractors: "int?" });
  const correct = d.correct_answer.trim();
  const n = Math.min(10, Math.max(1, Number(d.num_distractors ?? 3)));
  const out = [];
  const add = (v) => {
    if (v && v !== correct && !out.includes(v) && out.length < n) out.push(v);
  };
  for (const v of SUBSTITUTIONS[correct.toLowerCase()] || []) add(v);
  if (/^\d+$/.test(correct)) {
    const num = Number(correct);
    for (const delta of [1, -1, 2, -2, 10]) add(String(num + delta));
  } else if (correct.length > 3) {
    add(correct + "s");
    add(correct.length > 4 ? correct.slice(0, -1) : correct + "ed");
    add(correct.startsWith("non-") ? correct.slice(4) : "non-" + correct);
  }
  if (correct === correct.toLowerCase()) add(correct.charAt(0).toUpperCase() + correct.slice(1));
  while (out.length < n) out.push(`Option ${out.length + 1}`);
  return { correct_answer: correct, distractors: out };
});
