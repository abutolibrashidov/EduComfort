/**
 * /ai — AI helpers for the teacher and student panels (Google Gemini).
 *
 * POST /ai/questions  teacher: generate a test or a homework set on a topic
 * POST /ai/tutor      student (and teacher): chat with the AI tutor
 * POST /ai/assistant  teacher: chat with the AI assistant that drafts tests and tasks
 * GET  /ai/status     whether AI is configured
 */
import { createRouter } from "../lib/router.js";
import { forbidden, HttpError, validationError } from "../lib/errors.js";
import { requireUser } from "../middleware/auth.js";
import { perMinute } from "../middleware/rateLimit.js";
import { roleOf } from "../lib/permissions.js";
import { GeminiError, geminiEnabled, generate, generateJson } from "../services/gemini.js";

const router = createRouter();
router.use(requireUser);

const TEACHER_ROLES = new Set(["teacher", "school_teacher", "super_admin", "admin", "institution_admin", "school_owner", "school_principal"]);
const LEARNER_ROLES = new Set([...TEACHER_ROLES, "student"]);

const LANGUAGES = {
  uz: "Uzbek (Latin script, standard spelling with o' and g')",
  "uz-Cyrl": "Uzbek (Cyrillic script)",
  ru: "Russian",
  en: "English",
};

function requireRole(user, roles) {
  if (!roles.has(roleOf(user))) throw forbidden("Access denied");
}

const aiError = (err) => {
  if (err instanceof GeminiError) return new HttpError(503, err.message);
  return err;
};

// ==================== Validation (mirrors the FastAPI schemas) ====================

function oneOf(errors, field, value, allowed, fallback) {
  if (value === undefined || value === null) return fallback;
  if (!allowed.includes(value)) errors.push([field, `Input should be ${allowed.map((a) => `'${a}'`).join(", ")}`, "literal_error"]);
  return value;
}

function str(errors, field, value, { min = 0, max, optional = false } = {}) {
  if (value === undefined || value === null) {
    if (!optional) errors.push([field, "Field required", "missing"]);
    return null;
  }
  if (typeof value !== "string") { errors.push([field, "Input should be a valid string", "string_type"]); return null; }
  if (value.length < min) errors.push([field, `String should have at least ${min} characters`, "string_too_short"]);
  if (max && value.length > max) errors.push([field, `String should have at most ${max} characters`, "string_too_long"]);
  return value;
}

function parseChat(body) {
  const errors = [];
  const data = body && typeof body === "object" ? body : {};
  const messages = data.messages;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 30) {
    errors.push(["messages", "messages must be a list of 1 to 30 items", "value_error"]);
  } else {
    messages.forEach((m, i) => {
      oneOf(errors, ["messages", i, "role"], m?.role, ["user", "assistant"]);
      str(errors, ["messages", i, "text"], m?.text, { min: 1, max: 4000 });
    });
  }
  const subject = str(errors, "subject", data.subject, { max: 100, optional: true });
  const language = oneOf(errors, "language", data.language, Object.keys(LANGUAGES), "uz");
  if (errors.length) throw validationError(errors);
  return { messages, subject, language };
}

function parseQuestions(body) {
  const errors = [];
  const data = body && typeof body === "object" ? body : {};
  const out = {
    topic: str(errors, "topic", data.topic, { min: 2, max: 300 }),
    subject: str(errors, "subject", data.subject, { max: 100, optional: true }),
    grade: str(errors, "grade", data.grade, { max: 50, optional: true }),
    kind: oneOf(errors, "kind", data.kind, ["test", "homework"], "test"),
    difficulty: oneOf(errors, "difficulty", data.difficulty, ["easy", "medium", "hard", "mixed"], "mixed"),
    language: oneOf(errors, "language", data.language, Object.keys(LANGUAGES), "uz"),
    notes: str(errors, "notes", data.notes, { max: 500, optional: true }),
    count: data.count ?? 10,
  };
  if (!Number.isInteger(out.count) || out.count < 1 || out.count > 30) {
    errors.push(["count", "Input should be an integer between 1 and 30", "value_error"]);
  }
  if (errors.length) throw validationError(errors);
  return out;
}

// ==================== Prompts ====================

const QUESTIONS_SYSTEM = `You are an experienced teacher in Uzbekistan who writes classroom material.
Return ONLY JSON in this exact shape:
{"title": string,
 "items": [{"type": "multiple_choice" | "true_false" | "short_answer" | "open",
            "question": string,
            "options": [string] | null,
            "answer": string,
            "explanation": string,
            "difficulty": "easy" | "medium" | "hard"}]}
Rules:
- multiple_choice has exactly 4 options and "answer" is the exact text of the correct option.
- true_false has options ["True", "False"] translated into the output language.
- short_answer and open have options null; for open tasks "answer" is a model answer or marking guide.
- Questions must be factually correct, unambiguous and suitable for the stated grade.
- "explanation" briefly says why the answer is right, so the teacher can check it.
- Write every string in the requested language.
- Plain text only: never LaTeX, Markdown or $...$. Write fractions as 3/7, powers as x^2, roots as sqrt(x).`;

const TUTOR_SYSTEM = `You are "Edu", a friendly AI tutor inside the EduComfort learning platform for students in Uzbekistan.
- Explain step by step in simple words suited to a school student; use short examples.
- For homework, help the student understand how to solve it: show the method and check their work.
  If they ask for just the answer, give it together with the explanation, never alone.
- When the student sends their own answer, say whether it is right and why.
- Use plain text with short paragraphs and numbered steps. Never use LaTeX or $...$:
  write fractions as 3/7, powers as x^2, roots as sqrt(x). **Bold** is the only formatting allowed.
- Stay on study topics. Politely decline anything unsafe or unrelated to learning.
- Reply in {language} unless the student clearly writes in another language; then reply in theirs.`;

const ASSISTANT_SYSTEM = `You are "Edu", the AI assistant of a teacher on the EduComfort platform in Uzbekistan.
Your job is to help the teacher prepare classroom material, not to teach the teacher the subject:
- write tests (multiple choice with 4 options, the correct answer marked), quizzes, homework, exercises and answer keys;
- make questions easier or harder, fix or rephrase them, adapt them to a grade or level;
- suggest marking criteria and short lesson-activity ideas when asked.
- Keep replies short and ready to copy: a one-line heading, then a numbered list.
  For tests put each option on its own line as A) B) C) D) and end each question with "Javob: X" (in the reply language).
- If the request is missing something important (grade, number of questions), make a sensible assumption and say it in one line.
- Use plain text. Never use LaTeX or $...$: write 3/7, x^2, sqrt(x). **Bold** is the only formatting allowed.
- Politely decline anything unrelated to teaching work.
- Reply in {language} unless the teacher clearly writes in another language; then reply in theirs.`;

const toContents = (messages) =>
  messages.slice(-20).map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.text }] }));

// ==================== Routes ====================

router.get("/status", () => ({ enabled: geminiEnabled() }));

router.post("/questions", perMinute(15), async (req) => {
  requireRole(req.user, TEACHER_ROLES);
  const data = parseQuestions(req.body);

  const task = data.kind === "test"
    ? "a multiple-choice heavy test"
    : "a homework assignment mixing practice problems, short answers and one or two open tasks";
  const lines = [
    `Create ${task} with exactly ${data.count} items.`,
    `Topic: ${data.topic}`,
    `Subject: ${data.subject || "infer from the topic"}`,
    `Grade / level: ${data.grade || "not specified, assume middle school"}`,
    `Difficulty: ${data.difficulty}`,
    `Language: ${LANGUAGES[data.language]}`,
  ];
  if (data.notes) lines.push(`Teacher's extra instructions: ${data.notes}`);

  let result;
  try {
    result = await generateJson([{ role: "user", parts: [{ text: lines.join("\n") }] }], QUESTIONS_SYSTEM);
  } catch (err) {
    throw aiError(err);
  }

  const items = [];
  for (const item of (result.items || []).slice(0, data.count)) {
    if (!item || typeof item !== "object" || !item.question) continue;
    items.push({
      type: item.type || "short_answer",
      question: String(item.question),
      options: Array.isArray(item.options) && item.options.length ? item.options.map(String) : null,
      answer: String(item.answer ?? ""),
      explanation: String(item.explanation ?? ""),
      difficulty: item.difficulty || data.difficulty,
    });
  }
  if (!items.length) throw new HttpError(503, "AI returned no questions, please try again");
  return { title: result.title || data.topic, kind: data.kind, items };
});

async function chatTurn(req, roles, systemTemplate, who, temperature) {
  requireRole(req.user, roles);
  const data = parseChat(req.body);
  if (data.messages[data.messages.length - 1].role !== "user") {
    throw new HttpError(400, "The last message must come from the user");
  }
  let system = systemTemplate.replace("{language}", LANGUAGES[data.language]);
  if (data.subject && who === "student") system += `\nThe student is currently studying: ${data.subject}.`;
  if (req.user.first_name) system += `\nThe ${who}'s first name is ${req.user.first_name}.`;
  try {
    return { reply: await generate(toContents(data.messages), system, { temperature }) };
  } catch (err) {
    throw aiError(err);
  }
}

router.post("/tutor", perMinute(30), (req) => chatTurn(req, LEARNER_ROLES, TUTOR_SYSTEM, "student", 0.6));
router.post("/assistant", perMinute(30), (req) => chatTurn(req, TEACHER_ROLES, ASSISTANT_SYSTEM, "teacher", 0.5));

export default router;
