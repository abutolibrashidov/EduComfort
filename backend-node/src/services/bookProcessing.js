/**
 * Background book processing, run in-process one job at a time (replaces the
 * Celery workers): page extraction for student books and the AI pipeline for
 * interactive books.
 */
import fs from "node:fs";
import { db, findById, insert, insertMany, update, transaction } from "../db/index.js";
import { logger } from "../lib/logger.js";
import { localPath } from "../lib/storage.js";
import { extractBookContent } from "./bookContent.js";
import { aiEnabled, aiModel, segmentBookIntoUnits, generateExercisesForUnit } from "./ai.js";

const queue = [];
let running = false;

/** Run `fn` after the jobs queued before it. Errors are logged, never thrown. */
export function enqueue(label, fn) {
  queue.push({ label, fn });
  if (!running) drain();
}

async function drain() {
  running = true;
  while (queue.length) {
    const { label, fn } = queue.shift();
    try {
      await fn();
    } catch (err) {
      logger.error(`Background job ${label} failed: ${err.message}`);
    }
  }
  running = false;
}

/** Bytes of a stored upload (local path relative to the server, or an S3 URL). */
export async function readStoredFile(filePath) {
  if (/^https?:\/\//.test(filePath)) {
    const res = await fetch(filePath, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`Could not download ${filePath}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  const p = localPath(filePath.startsWith("/") ? filePath : `/${filePath}`);
  if (!p || !fs.existsSync(p)) throw new Error(`File not found: ${filePath}`);
  return fs.promises.readFile(p);
}

/** Replace a student book's pages with freshly extracted content. */
export async function saveBookPages(bookId, content, method = "text_extraction") {
  await transaction(async (trx) => {
    await trx("book_contents").where("book_id", bookId).del();
    const rows = [];
    for (const ch of content.chapters) {
      for (const page of ch.pages) {
        rows.push({
          book_id: bookId,
          chapter_number: ch.chapter_number,
          chapter_title: ch.title,
          page_number: page.page_number,
          page_content: page.content,
          exercises: page.exercises || [],
          processing_method: method,
          ocr_confidence: 100,
          needs_review: false,
        });
      }
    }
    await insertMany("book_contents", rows, trx);
  });
}

/** Text extraction job for a student book (book_processing_jobs row). */
export async function runExtractionJob(jobId) {
  const job = await findById("book_processing_jobs", jobId);
  if (!job || job.status === "cancelled") return;
  const book = await findById("student_books", job.book_id);
  await update("book_processing_jobs", { id: job.id }, { status: "processing", started_at: new Date() });
  try {
    if (!book) throw new Error("Book not found");
    if (job.job_type !== "text_extraction") {
      throw new Error("This file needs OCR (scanned pages or images), which is not available on this server. Upload a text-based PDF or DOCX.");
    }
    const content = await extractBookContent(await readStoredFile(book.file_path), book.file_type);
    await saveBookPages(book.id, content);
    await update("book_processing_jobs", { id: job.id }, {
      status: "completed",
      completed_at: new Date(),
      job_metadata: { ...(job.job_metadata || {}), total_pages: content.total_pages, pages_processed: content.total_pages, processing_method: "text_extraction" },
    });
    logger.info(`Book ${book.id}: ${content.total_pages} pages extracted`);
  } catch (err) {
    await update("book_processing_jobs", { id: job.id }, {
      status: "failed",
      completed_at: new Date(),
      error_message: err.message,
    });
    throw err;
  }
}

/** Pick the pipeline for an upload: text extraction, or OCR for images/scans. */
export async function detectPipeline(buffer, fileType) {
  const type = String(fileType).toLowerCase();
  if (["png", "jpg", "jpeg"].includes(type)) return { pipeline: "ocr_tesseract", analysis: { classification: "image", total_pages: 1 } };
  if (type === "pdf") {
    try {
      const content = await extractBookContent(buffer, "pdf");
      const avg = content.total_pages ? content.full_text.length / content.total_pages : 0;
      return {
        pipeline: content.is_scanned ? "ocr_tesseract" : "text_extraction",
        analysis: { classification: content.is_scanned ? "scanned" : "text", avg_chars_per_page: Math.round(avg), total_pages: content.total_pages },
      };
    } catch {
      return { pipeline: "text_extraction", analysis: { classification: "unknown", total_pages: 0 } };
    }
  }
  return { pipeline: "text_extraction", analysis: { classification: "text", total_pages: 0 } };
}

// ───────────────────────── AI pipeline (interactive books) ─────────────────────────

function unitText(fullText, startPage, endPage, totalPages) {
  const perPage = totalPages > 0 ? fullText.length / totalPages : 0;
  return fullText.slice(Math.trunc((startPage - 1) * perPage), Math.trunc(endPage * perPage));
}

async function failBook(book, logId, message) {
  await update("books", { id: book.id }, { processing_status: "needs_review", needs_manual_review: true });
  if (logId) await update("ai_processing_logs", { id: logId }, { status: "failed", error_message: message, completed_at: new Date() });
  logger.warn(`AI processing of book ${book.id} failed: ${message}`);
}

/** Extract text → split into units → generate exercises → save; costs are charged to AI credits. */
export async function processBookWithAI(bookId) {
  const book = await findById("books", bookId);
  if (!book) return;
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const inst = await findById("institutions", book.institution_id);

  if (!inst || !((inst.ai_credits_balance || 0) > 0)) {
    await update("books", { id: book.id }, { processing_status: "failed", needs_manual_review: true });
    await insert("ai_processing_logs", {
      book_id: book.id, job_id: `ai_book_${book.id}_${stamp}`, operation_type: "check_credits", ai_model: "system",
      status: "failed", error_message: "Insufficient AI credits. Please top up your balance.", started_at: new Date(), completed_at: new Date(),
    });
    return;
  }
  if (!aiEnabled()) {
    await update("books", { id: book.id }, { processing_status: "failed", needs_manual_review: true });
    await insert("ai_processing_logs", {
      book_id: book.id, job_id: `ai_book_${book.id}_${stamp}`, operation_type: "full_extraction", ai_model: "none",
      status: "failed", error_message: "OPENAI_API_KEY is not configured on the server.", started_at: new Date(), completed_at: new Date(),
    });
    return;
  }

  await update("books", { id: book.id }, { processing_status: "processing" });
  const log = await insert("ai_processing_logs", {
    book_id: book.id, job_id: `ai_book_${book.id}_${stamp}`, operation_type: "full_extraction", ai_model: aiModel(), status: "processing", started_at: new Date(),
  });

  let content;
  try {
    content = await extractBookContent(await readStoredFile(book.file_path), book.file_type);
  } catch (err) {
    return failBook(book, log.id, `Failed to extract text from book: ${err.message}`);
  }
  if (!content.full_text.trim()) return failBook(book, log.id, "Failed to extract text from book");
  await update("books", { id: book.id }, { total_pages: content.total_pages });

  const [segmented, segMeta] = await segmentBookIntoUnits(content.full_text, content.total_pages, book.title);
  if (!segmented) return failBook(book, log.id, `Unit segmentation failed: ${segMeta?.error || "Unknown error"}`);
  let tokens = segMeta.tokens_used || 0;
  let cost = segMeta.cost_usd || 0;

  // Re-processing replaces earlier AI output
  await db("exercises").where("book_id", book.id).del();
  await db("units").where("book_id", book.id).del();

  let exerciseCount = 0;
  for (const u of segmented.units) {
    const text = unitText(content.full_text, u.start_page, u.end_page, content.total_pages).slice(0, 50000);
    const unit = await insert("units", {
      book_id: book.id, unit_number: u.unit_number, title: u.title, description: u.description, start_page: u.start_page,
      end_page: Math.max(u.end_page, u.start_page), learning_objectives: u.learning_objectives, content_text: text,
      ai_confidence: segmented.confidence, ai_generated: true, extraction_method: "ai_detected", needs_review: segmented.confidence < 70,
    });
    const [generated, exMeta] = await generateExercisesForUnit(text, u.title, u.unit_number, 8);
    if (!generated) {
      await update("units", { id: unit.id }, { needs_review: true });
      continue;
    }
    tokens += exMeta.tokens_used || 0;
    cost += exMeta.cost_usd || 0;
    await insertMany(
      "exercises",
      generated.exercises.map((e, i) => ({
        unit_id: unit.id, book_id: book.id, exercise_number: e.exercise_number, sequence_order: i + 1,
        exercise_type: e.exercise_type, question_text: e.question_text, instructions: e.instructions, options: e.options,
        correct_answer: e.correct_answer, explanation: e.explanation, hints: e.hints, difficulty_level: e.difficulty_level,
        estimated_time_seconds: e.estimated_time_seconds, points: 1,
        auto_gradable: ["multiple_choice", "true_false"].includes(e.exercise_type),
        requires_teacher_grading: ["short_answer", "essay"].includes(e.exercise_type),
        ai_confidence: generated.confidence, ai_generated: true, extraction_source: "ai_generated",
        // AI exercises always wait for a teacher's review
        needs_review: true, source_page_number: unit.start_page,
      }))
    );
    exerciseCount += generated.exercises.length;
  }

  await update("books", { id: book.id }, {
    processing_status: "completed", ai_model_used: aiModel(), ai_processing_cost: cost, overall_confidence: segmented.confidence,
    ai_processed_at: new Date(), needs_manual_review: true,
  });
  await update("ai_processing_logs", { id: log.id }, {
    status: "success", tokens_used: tokens, cost_usd: cost, confidence_score: segmented.confidence, completed_at: new Date(),
    output_data: { units_created: segmented.units.length, exercises_created: exerciseCount, average_confidence: segmented.confidence },
  });
  if (cost > 0) await db("institutions").where("id", book.institution_id).decrement("ai_credits_balance", cost);
  logger.info(`AI processed book ${book.id}: ${segmented.units.length} units, ${exerciseCount} exercises, $${cost.toFixed(4)}`);
}
