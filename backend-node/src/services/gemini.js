/**
 * Thin client for the Google Gemini REST API (generateContent).
 * Used by the /ai router: the teacher question generator, the student tutor and the teacher assistant.
 */
import { settings } from "../config.js";
import { logger } from "../lib/logger.js";

const API_URL = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
// Tried in order after GEMINI_MODEL when a model is overloaded (503), rate-limited (429) or retired (404)
const FALLBACK_MODELS = ["gemini-flash-lite-latest", "gemini-3-flash-preview"];
// A busy model can hang instead of answering 503; give up on it and try the next one
const PER_MODEL_TIMEOUT_MS = 30_000;

// The model that answered last; tried first next time so a busy model doesn't slow every request
let lastGood = null;

export class GeminiError extends Error {}

export const geminiEnabled = () => Boolean(settings.GEMINI_API_KEY);

/** One generateContent call; `contents` is Gemini's [{role: "user"|"model", parts: [{text}]}] list. */
export async function generate(contents, system, { asJson = false, temperature = 0.7 } = {}) {
  if (!geminiEnabled()) throw new GeminiError("AI is not configured");

  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { temperature, maxOutputTokens: 8192, ...(asJson ? { responseMimeType: "application/json" } : {}) },
  };

  const models = [...new Set([lastGood, settings.GEMINI_MODEL, ...FALLBACK_MODELS].filter(Boolean))];
  let lastError = null;
  for (const model of models) {
    let res;
    try {
      res = await fetch(API_URL(model), {
        method: "POST",
        headers: { "x-goog-api-key": settings.GEMINI_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(PER_MODEL_TIMEOUT_MS),
      });
    } catch (err) {
      lastError = `${model}: ${err.message}`;
      continue;
    }
    if ([404, 429, 500, 503].includes(res.status)) {
      lastError = `${model}: HTTP ${res.status}`;
      continue;
    }
    if (!res.ok) {
      logger.error(`Gemini ${model} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
      throw new GeminiError(`AI request failed (${res.status})`);
    }
    let text = "";
    try {
      const parts = (await res.json()).candidates?.[0]?.content?.parts || [];
      text = parts.filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
    } catch {
      text = "";
    }
    if (text) {
      lastGood = model;
      return text;
    }
    lastError = `${model}: empty response`;
  }
  logger.warn(`Gemini unavailable: ${lastError}`);
  throw new GeminiError("AI is busy right now, please try again");
}

export async function generateJson(contents, system, { temperature = 0.7 } = {}) {
  const text = (await generate(contents, system, { asJson: true, temperature }))
    .trim().replace(/^```json/, "").replace(/^```/, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiError("AI returned an unreadable answer, please try again");
  }
}
