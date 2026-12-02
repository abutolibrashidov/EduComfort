/**
 * AI book processing (OpenAI chat completions, JSON mode): split a book into
 * learning units and generate exercises for each unit.
 */
import { settings } from "../config.js";
import { logger } from "../lib/logger.js";

const COST_PER_1K_TOKENS = 0.045;
export const aiEnabled = () => Boolean(settings.OPENAI_API_KEY);
export const aiModel = () => settings.OPENAI_MODEL || "gpt-3.5-turbo";

async function chatJson(system, user, { temperature = 0.3, maxTokens = 4000 } = {}) {
  if (!aiEnabled()) return [null, { error: "OpenAI client not initialized" }];
  const started = Date.now();
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${settings.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: aiModel(),
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(180_000),
    });
    const body = await res.json();
    if (!res.ok) return [null, { error: body?.error?.message || `OpenAI HTTP ${res.status}` }];
    const tokens = body.usage?.total_tokens || 0;
    const meta = {
      tokens_used: tokens,
      processing_time_ms: Date.now() - started,
      cost_usd: (tokens / 1000) * COST_PER_1K_TOKENS,
      model: aiModel(),
      finish_reason: body.choices?.[0]?.finish_reason,
    };
    return [JSON.parse(body.choices?.[0]?.message?.content || "{}"), meta];
  } catch (err) {
    logger.error(`OpenAI request failed: ${err.message}`);
    return [null, { error: err.message }];
  }
}

export async function segmentBookIntoUnits(bookText, totalPages, bookTitle = "") {
  const text = bookText.length > 30000 ? bookText.slice(0, 30000) + "\n\n[... text truncated ...]" : bookText;
  const prompt = `Analyze the following textbook content and identify logical learning units (chapters or lessons).

Book Title: ${bookTitle}
Total Pages: ${totalPages}

Book Content:
${text}

Your task:
1. Identify distinct learning units (chapters, lessons, or modules)
2. For each unit, provide: unit_number (sequential, from 1), title, start_page, end_page,
   learning_objectives (2-5 specific objectives), description (1-2 sentences)
3. Provide an overall confidence score (0-100) for your segmentation

Return JSON with this exact structure:
{"units": [{"unit_number": 1, "title": "...", "start_page": 1, "end_page": 15, "learning_objectives": ["..."], "description": "..."}], "total_units": 5, "confidence": 85}

Be precise and ensure page ranges don't overlap. If you cannot determine exact pages, estimate based on content flow.`;
  const [data, meta] = await chatJson(
    "You are an expert educational content analyzer. You identify logical learning units in textbooks and create structured learning objectives.",
    prompt
  );
  if (!data) return [null, meta];
  if (!Array.isArray(data.units)) return [null, { error: "Invalid AI response format" }];
  const units = data.units
    .filter((u) => u && u.title)
    .map((u, i) => ({
      unit_number: Number(u.unit_number) || i + 1,
      title: String(u.title),
      start_page: Math.max(1, Number(u.start_page) || 1),
      end_page: Math.max(1, Number(u.end_page) || Number(u.start_page) || 1),
      learning_objectives: Array.isArray(u.learning_objectives) ? u.learning_objectives.map(String) : [],
      description: u.description ? String(u.description) : null,
    }));
  return [{ units, confidence: Number(data.confidence) || 0 }, meta];
}

const EXERCISE_TYPES = ["multiple_choice", "gap_filling", "true_false", "short_answer"];

export async function generateExercisesForUnit(unitText, unitTitle, unitNumber, targetCount = 8) {
  const text = unitText.length > 15000 ? unitText.slice(0, 15000) + "\n\n[... text truncated ...]" : unitText;
  const prompt = `Create ${targetCount} interactive exercises for the following learning unit.

Unit ${unitNumber}: ${unitTitle}

Unit Content:
${text}

Include a mix of multiple choice (4 options A-D), gap filling, true/false and short answer questions.
For each exercise provide: exercise_number ("1", "2", ...), exercise_type (one of "multiple_choice", "gap_filling", "true_false", "short_answer"),
question_text, instructions (optional), options (MCQ only: {"A": "...", "B": "...", "C": "...", "D": "..."}),
correct_answer (MCQ: "A"-"D"; gap_filling: string or array; true_false: "true"/"false"), explanation,
hints (optional, 1-2), difficulty_level ("beginner" | "intermediate" | "advanced"), estimated_time_seconds.
Also provide an overall confidence score (0-100).

Return JSON: {"exercises": [...], "total_exercises": ${targetCount}, "confidence": 90}

Make exercises engaging, clear, and directly related to the unit content.`;
  const [data, meta] = await chatJson(
    "You are an expert educational content creator. You create diverse, engaging interactive exercises that test comprehension and application of learning material.",
    prompt
  );
  if (!data) return [null, meta];
  if (!Array.isArray(data.exercises)) return [null, { error: "Invalid AI response format" }];
  const exercises = data.exercises
    .filter((e) => e && e.question_text && EXERCISE_TYPES.includes(e.exercise_type))
    .map((e, i) => ({
      exercise_number: String(e.exercise_number ?? i + 1),
      exercise_type: e.exercise_type,
      question_text: String(e.question_text),
      instructions: e.instructions ?? null,
      options: e.options && typeof e.options === "object" ? e.options : null,
      correct_answer: e.correct_answer ?? null,
      explanation: e.explanation ?? null,
      hints: Array.isArray(e.hints) ? e.hints : null,
      difficulty_level: e.difficulty_level ?? null,
      estimated_time_seconds: Number(e.estimated_time_seconds) || null,
    }));
  return [{ exercises, confidence: Number(data.confidence) || 0 }, meta];
}
