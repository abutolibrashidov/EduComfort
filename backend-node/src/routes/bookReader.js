/** /book-reader — page-by-page reading of student books with progress, plus teacher review of pages. */
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, hydrate, hydrateAll, insert, update, where } from "../db/index.js";
import { HttpError, forbidden, notFound } from "../lib/errors.js";
import { intParam, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isTeacher, isAdminOrHigher, isPlatformOwner } from "../lib/permissions.js";
import { canAccessStudentBook } from "./books.js";
import { enqueue, readStoredFile, saveBookPages, runExtractionJob } from "../services/bookProcessing.js";
import { extractBookContent } from "../services/bookContent.js";
import { logger } from "../lib/logger.js";

export const bookReader = createRouter();
bookReader.use(requireUser);

async function loadBook(req) {
  const book = await findById("student_books", intParam(req.params.bookId, "book_id"));
  if (!book) throw notFound("Book not found");
  return book;
}

/** Pages are stored once, on the teacher's master copy of the file. */
async function masterOf(book) {
  if (book.assigned_to_student_id == null) return book;
  const row = await db("student_books").where({ file_path: book.file_path }).whereNull("assigned_to_student_id").orderBy("id").first();
  if (!row) throw notFound("Master book not found");
  return hydrate("student_books", row);
}

async function readable(req) {
  const book = await loadBook(req);
  if (!(await canAccessStudentBook(req.user, book))) throw forbidden("You don't have access to this book");
  return { book, master: await masterOf(book) };
}

bookReader.post("/books/:bookId/extract", async (req) => {
  if (!isTeacher(req.user)) throw forbidden("Only teachers can extract book content");
  const book = await loadBook(req);
  if (book.assigned_by_id !== req.user.id) throw forbidden("You can only extract content from books you uploaded");
  const master = await masterOf(book);
  enqueue(`extract_${master.id}`, async () => {
    const content = await extractBookContent(await readStoredFile(master.file_path), master.file_type);
    await saveBookPages(master.id, content);
    logger.info(`Content extraction completed for book ${master.id}`);
  });
  return { message: "Content extraction started in background" };
});

bookReader.get("/books/:bookId/extraction-status", async (req) => {
  const book = await loadBook(req);
  const master = await masterOf(book).catch(() => book);
  const pages = Number((await db("book_contents").where("book_id", master.id).count({ c: "*" }).first())?.c || 0);
  const chapters = Number((await db("book_contents").where("book_id", master.id).countDistinct({ c: "chapter_number" }).first())?.c || 0);
  return { book_id: book.id, is_extracted: pages > 0, total_pages: pages, total_chapters: chapters, status: pages > 0 ? "ready" : "not_extracted" };
});

bookReader.get("/books/:bookId/pages/:pageNumber", async (req) => {
  const { master } = await readable(req);
  const page = await findOne("book_contents", { book_id: master.id, page_number: intParam(req.params.pageNumber, "page_number") });
  if (!page) throw notFound("Page not found. Book content may not be extracted yet.");
  let exercises = page.exercises || [];
  if (typeof exercises === "string") {
    try {
      exercises = JSON.parse(exercises);
    } catch {
      exercises = [];
    }
  }
  return {
    page_number: page.page_number,
    chapter_number: page.chapter_number,
    chapter_title: page.chapter_title,
    // A teacher's corrected text replaces the raw extraction
    content: page.is_reviewed && page.reviewed_text ? page.reviewed_text : page.page_content,
    exercises,
    file_type: master.file_type || "pdf",
  };
});

bookReader.get("/books/:bookId/chapters", async (req) => {
  const { master } = await readable(req);
  const rows = await db("book_contents")
    .where("book_id", master.id)
    .groupBy("chapter_number", "chapter_title")
    .orderBy("chapter_number")
    .select("chapter_number", "chapter_title")
    .count({ c: "*" });
  return rows.map((r) => ({ chapter_number: r.chapter_number, title: r.chapter_title, page_count: Number(r.c) }));
});

const progressOut = (p) => ({
  current_page: p.current_page ?? 1,
  current_chapter: p.current_chapter ?? 1,
  total_pages_read: p.total_pages_read ?? 0,
  completion_percentage: p.completion_percentage ?? 0,
  time_spent_minutes: p.time_spent_minutes ?? 0,
  bookmarks: p.bookmarks ?? null,
});

bookReader.get("/books/:bookId/my-progress", async (req) => {
  if (req.user.role !== "student") throw forbidden("Only students can access this endpoint");
  const { book } = await readable(req);
  let p = await findOne("student_book_progress", { student_id: req.user.id, book_id: book.id });
  if (!p) p = await insert("student_book_progress", { student_id: req.user.id, book_id: book.id, current_page: 1, current_chapter: 1, total_pages_read: 0, completion_percentage: 0, time_spent_minutes: 0 });
  return progressOut(p);
});

bookReader.post("/books/:bookId/progress", async (req) => {
  if (req.user.role !== "student") throw forbidden("Only students can update progress");
  const { book, master } = await readable(req);
  const d = validateBody(req.body, { current_page: "int", current_chapter: "int", time_spent_minutes: "numeric" });
  let p = await findOne("student_book_progress", { student_id: req.user.id, book_id: book.id });
  if (!p) p = await insert("student_book_progress", { student_id: req.user.id, book_id: book.id });
  const page = Number(d.current_page);
  const read = Math.max(p.total_pages_read || 0, page);
  const total = Number((await db("book_contents").where("book_id", master.id).count({ c: "*" }).first())?.c || 0);
  await update("student_book_progress", { id: p.id }, {
    current_page: page,
    current_chapter: Number(d.current_chapter),
    time_spent_minutes: (p.time_spent_minutes || 0) + Number(d.time_spent_minutes),
    last_read_at: new Date(),
    total_pages_read: read,
    completion_percentage: total ? Math.min(100, (read / total) * 100) : p.completion_percentage || 0,
    completed_at: total && read >= total ? p.completed_at || new Date() : p.completed_at,
  });
  return { message: "Progress updated successfully" };
});

bookReader.post("/books/:bookId/exercises/submit", async (req) => {
  if (req.user.role !== "student") throw forbidden("Only students can submit exercises");
  const { master } = await readable(req);
  const d = validateBody(req.body, { exercise_number: "string", student_answer: "string" });
  const content = await db("book_contents").where("book_id", master.id).orderBy("page_number").first("id");
  if (!content) throw notFound("Book content not found");
  await insert("student_book_answers", {
    student_id: req.user.id, book_id: master.id, content_id: content.id, exercise_number: d.exercise_number, student_answer: d.student_answer,
  });
  return { message: "Answer submitted successfully" };
});

bookReader.get("/books/:bookId/analytics", async (req) => {
  if (!isTeacher(req.user) && !isAdminOrHigher(req.user)) throw forbidden("Only teachers can access analytics");
  const book = await loadBook(req);
  if (!(await canAccessStudentBook(req.user, book))) throw forbidden("You don't have access to this book");
  // Progress is kept on each student's own copy of the file
  const copies = await db("student_books").where("file_path", book.file_path).select("id");
  const records = hydrateAll("student_book_progress", await db("student_book_progress").whereIn("book_id", copies.map((c) => c.id)));
  const n = records.length;
  const avg = (k) => (n ? Math.round((records.reduce((s, r) => s + (r[k] || 0), 0) / n) * 100) / 100 : 0);
  return {
    total_students: n,
    average_completion: avg("completion_percentage"),
    average_time_spent_minutes: avg("time_spent_minutes"),
    students: records.map((p) => ({ student_id: p.student_id, current_page: p.current_page, completion_percentage: p.completion_percentage, time_spent_minutes: p.time_spent_minutes, last_read_at: p.last_read_at })),
  };
});

// ───────────────────────── /book-review ─────────────────────────

export const bookReview = createRouter();
bookReview.use(requireUser);

async function reviewableBook(req) {
  if (!(isTeacher(req.user) || isAdminOrHigher(req.user) || isPlatformOwner(req.user))) {
    throw forbidden("Only teachers and admins can access review pages");
  }
  const book = await loadBook(req);
  if (book.assigned_by_id !== req.user.id && !isPlatformOwner(req.user)) {
    const uploader = await findById("users", book.assigned_by_id);
    if (!uploader || uploader.institution_id !== req.user.institution_id) throw forbidden("You can only review books within your institution");
  }
  return masterOf(book);
}

bookReview.get("/books/:bookId/pages/review", async (req) => {
  const master = await reviewableBook(req);
  const pages = hydrateAll("book_contents", await db("book_contents").where({ book_id: master.id, needs_review: where("book_contents", { needs_review: true }).needs_review }).orderBy("page_number"));
  return pages.map((p) => ({
    id: p.id,
    page_number: p.page_number,
    chapter_number: p.chapter_number,
    chapter_title: p.chapter_title || "Untitled",
    ocr_confidence: p.ocr_confidence || 0,
    needs_review: p.needs_review,
    is_reviewed: Boolean(p.is_reviewed),
    page_content: p.page_content,
    reviewed_text: p.reviewed_text ?? null,
    reviewed_at: p.reviewed_at ?? null,
  }));
});

bookReview.put("/books/:bookId/pages/:pageNumber/review", async (req) => {
  const master = await reviewableBook(req);
  const { reviewed_text } = validateBody(req.body, { reviewed_text: "string" });
  const pageNumber = intParam(req.params.pageNumber, "page_number");
  const page = await findOne("book_contents", { book_id: master.id, page_number: pageNumber });
  if (!page) throw notFound("Page not found");
  const now = new Date();
  await update("book_contents", { id: page.id }, { reviewed_text, reviewed_by: req.user.id, reviewed_at: now, is_reviewed: true, needs_review: false });
  return { message: "Page review submitted successfully", page_number: pageNumber, is_reviewed: true, reviewed_at: now.toISOString() };
});

// ───────────────────────── /book-jobs ─────────────────────────

export const bookJobs = createRouter();
bookJobs.use(requireUser);

function jobOut(j) {
  const meta = j.job_metadata || {};
  return {
    id: j.id,
    book_id: j.book_id,
    status: j.status,
    job_type: j.job_type,
    priority: j.priority,
    created_at: j.created_at,
    started_at: j.started_at ?? null,
    completed_at: j.completed_at ?? null,
    retry_count: j.retry_count || 0,
    max_retries: j.max_retries ?? 3,
    error_message: j.error_message ?? null,
    metadata: meta,
    progress_percentage: meta.total_pages ? Math.trunc(((meta.pages_processed || 0) / meta.total_pages) * 100) : 0,
    can_retry: j.status === "failed" && (j.retry_count || 0) < (j.max_retries ?? 3),
  };
}

async function ownJob(req) {
  const job = await findById("book_processing_jobs", intParam(req.params.jobId, "job_id"));
  if (!job) throw notFound("Job not found");
  const book = await findById("student_books", job.book_id);
  if (!book) throw notFound("Book not found");
  if (isTeacher(req.user) && book.assigned_by_id !== req.user.id) throw forbidden("You can only view jobs for your own books");
  return job;
}

bookJobs.get("/book/:bookId/jobs", async (req) => {
  const book = await loadBook(req);
  if (isTeacher(req.user) && book.assigned_by_id !== req.user.id) throw forbidden("You can only view jobs for your own books");
  return hydrateAll("book_processing_jobs", await db("book_processing_jobs").where("book_id", book.id).orderBy("created_at", "desc")).map(jobOut);
});

bookJobs.get("/:jobId", async (req) => jobOut(await ownJob(req)));

bookJobs.post("/:jobId/retry", async (req) => {
  const job = await ownJob(req);
  const out = jobOut(job);
  if (!out.can_retry) {
    throw new HttpError(400, `Job cannot be retried. Status: ${job.status}, Retries: ${out.retry_count}/${out.max_retries}`);
  }
  await update("book_processing_jobs", { id: job.id }, { status: "queued", error_message: null, started_at: null, completed_at: null, retry_count: out.retry_count + 1 });
  const taskId = `job_${job.id}_retry${out.retry_count + 1}`;
  await update("book_processing_jobs", { id: job.id }, { celery_task_id: taskId });
  enqueue(taskId, () => runExtractionJob(job.id));
  return { message: "Job retry initiated", job_id: job.id, celery_task_id: taskId, status: "queued" };
});

bookJobs.delete("/:jobId", async (req) => {
  const job = await ownJob(req);
  if (!["queued", "processing"].includes(job.status)) {
    throw new HttpError(400, `Cannot cancel job with status: ${job.status}`);
  }
  await update("book_processing_jobs", { id: job.id }, { status: "cancelled", completed_at: new Date() });
  return { message: "Job cancelled", job_id: job.id };
});
