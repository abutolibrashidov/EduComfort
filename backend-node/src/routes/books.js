/** /books — teachers upload books and assign them to students or groups. */
import path from "node:path";
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, insertMany, update, where } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt, optBool, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { logger } from "../lib/logger.js";
import { requireUser } from "../middleware/auth.js";
import { isTeacher, isPlatformOwner } from "../lib/permissions.js";
import { saveUpload, uploader, extOf, localPath } from "../lib/storage.js";
import { enqueue, runExtractionJob, detectPipeline, processBookWithAI, readStoredFile } from "../services/bookProcessing.js";
import { aiEnabled } from "../services/ai.js";

const router = createRouter();
router.use(requireUser);

const ALLOWED = [".pdf", ".epub", ".docx", ".doc", ".png", ".jpg", ".jpeg"];
const BOOK_FIELDS = ["id", "title", "author", "subject_id", "description", "file_path", "cover_image", "file_size", "file_type", "assigned_by_id", "is_required", "is_active", "created_at"];
const bookOut = (b) => pick(b, BOOK_FIELDS, { is_required: false, is_active: true });
const ACTIVE = () => where("student_books", { is_active: true }).is_active;

function teacherOnly(user, message) {
  if (!isTeacher(user)) throw forbidden(message);
}

router.post("/upload", uploader({ maxMb: 100 }).single("file"), async (req) => {
  teacherOnly(req.user, "Only teachers can upload books");
  const file = req.file;
  if (!file) throw validationError([["file", "Field required", "missing"]]);
  if (!req.body?.title) throw validationError([["title", "Field required", "missing"]]);
  const ext = extOf(file.originalname);
  if (!ALLOWED.includes(ext)) throw badRequest(`File type not allowed. Allowed: ${ALLOWED.join(", ")}`);

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
  const url = await saveUpload(file, "books", { filename: `book_${req.user.id}_${stamp}${ext}` });
  const filePath = url.startsWith("/") ? url.slice(1) : url;
  const fileType = ext.slice(1);
  const { pipeline, analysis } = await detectPipeline(file.buffer, fileType);

  const book = await insert("student_books", {
    title: req.body.title,
    author: req.body.author || null,
    subject_id: optInt(req.body.subject_id),
    description: req.body.description || null,
    file_path: filePath,
    file_size: file.size,
    file_type: fileType,
    assigned_by_id: req.user.id,
    is_required: optBool(req.body.is_required) ?? false,
  });
  const job = await insert("book_processing_jobs", {
    book_id: book.id,
    job_type: pipeline,
    status: "queued",
    priority: 5,
    job_metadata: {
      file_size: file.size,
      file_type: fileType,
      detected_classification: analysis.classification || "unknown",
      text_density: analysis.avg_chars_per_page || 0,
      total_pages: analysis.total_pages || 0,
    },
  });
  const taskId = `job_${job.id}`;
  await update("book_processing_jobs", { id: job.id }, { celery_task_id: taskId });
  enqueue(taskId, () => runExtractionJob(job.id));

  // The same file also becomes a draft interactive book for AI processing
  if (["pdf", "docx", "doc"].includes(fileType)) {
    try {
      const ib = await insert("books", {
        title: book.title, author: book.author, subject: book.subject_id ? String(book.subject_id) : null, file_path: filePath,
        file_type: fileType, file_size_bytes: file.size, processing_status: "pending", institution_id: req.user.institution_id,
        uploaded_by_user_id: req.user.id, is_published: false,
      });
      if (aiEnabled()) enqueue(`ai_book_${ib.id}`, () => processBookWithAI(ib.id));
    } catch (err) {
      logger.warn(`Interactive book not created for student book ${book.id}: ${err.message}`);
    }
  }

  return {
    message: "Book uploaded successfully. Standard and AI processing started.",
    book_id: book.id,
    job_id: job.id,
    job_type: pipeline,
    celery_task_id: taskId,
    status: "queued",
    book: { id: book.id, title: book.title, author: book.author, file_type: book.file_type, file_size: book.file_size },
  };
});

/** Copy a teacher's master book to one student or every student of a group. */
router.post("/assign", async (req) => {
  teacherOnly(req.user, "Only teachers can assign books");
  const d = validateBody(req.body, { book_id: "int", assigned_to_group_id: "int?", assigned_to_student_id: "int?", is_required: "bool?" });
  const master = await db("student_books").where({ id: Number(d.book_id) }).whereNull("assigned_to_student_id").first();
  if (!master) throw notFound("Book not found in your library");
  if (master.assigned_by_id !== req.user.id) throw forbidden("You can only assign books you uploaded");
  if (!d.assigned_to_group_id && !d.assigned_to_student_id) throw badRequest("Must assign to either a group or a student");

  const copy = (studentId, groupId) => ({
    title: master.title, author: master.author, subject_id: master.subject_id, description: master.description,
    file_path: master.file_path, cover_image: master.cover_image, file_size: master.file_size, file_type: master.file_type,
    assigned_by_id: req.user.id, assigned_to_group_id: groupId, assigned_to_student_id: studentId, is_required: Boolean(d.is_required),
  });
  const alreadyHas = (studentId) =>
    db("student_books").where({ file_path: master.file_path, assigned_by_id: req.user.id, assigned_to_student_id: studentId, is_active: ACTIVE() }).first("id");

  if (d.assigned_to_group_id) {
    const group = await findById("groups", Number(d.assigned_to_group_id));
    if (!group || group.institution_id !== req.user.institution_id) throw notFound("Group not found");
    const students = await db("group_students").where("group_id", group.id).select("student_id");
    if (!students.length) throw badRequest("No active students in this group");
    const rows = [];
    for (const s of students) if (!(await alreadyHas(s.student_id))) rows.push(copy(s.student_id, group.id));
    await insertMany("student_books", rows);
    return { message: `Book assigned to ${rows.length} students in group` };
  }
  const student = await findById("users", Number(d.assigned_to_student_id));
  if (!student || student.institution_id !== req.user.institution_id) throw notFound("Student not found");
  if (await alreadyHas(student.id)) throw badRequest("Book already assigned to this student");
  await insert("student_books", copy(student.id, null));
  return { message: "Book assigned successfully" };
});

router.get("/my-library", async (req) => {
  teacherOnly(req.user, "Only teachers can access this endpoint");
  const rows = await db("student_books").where({ assigned_by_id: req.user.id, is_active: ACTIVE() }).whereNull("assigned_to_student_id").orderBy("created_at", "desc");
  return hydrateAll("student_books", rows).map(bookOut);
});

router.get("/my-books", async (req) => {
  if (req.user.role !== "student") throw forbidden("Only students can access this endpoint");
  let q = db("student_books").where({ assigned_to_student_id: req.user.id, is_active: ACTIVE() });
  const subjectId = optInt(req.query.subject_id);
  if (subjectId) q = q.where("subject_id", subjectId);
  return hydrateAll("student_books", await q.orderBy("created_at", "desc")).map(bookOut);
});

/** Whether the user may read this book (owner, assigned student, same-institution teacher or admin). */
export async function canAccessStudentBook(user, book) {
  if (isPlatformOwner(user)) return true;
  if (user.role === "student") {
    if (book.assigned_to_student_id === user.id) return true;
    if (book.assigned_to_group_id && (await findOne("group_students", { group_id: book.assigned_to_group_id, student_id: user.id }))) return true;
    // A master copy is readable when the student holds an assignment of the same file
    if (book.assigned_to_student_id == null) {
      return Boolean(await db("student_books").where({ file_path: book.file_path, assigned_to_student_id: user.id, is_active: ACTIVE() }).first("id"));
    }
    return false;
  }
  if (book.assigned_by_id === user.id) return true;
  const uploader = await findById("users", book.assigned_by_id);
  return Boolean(uploader && uploader.institution_id === user.institution_id && user.role !== "parent");
}

router.get("/:bookId/download", async (req, res) => {
  const book = await findById("student_books", intParam(req.params.bookId, "book_id"));
  if (!book) throw notFound("Book not found");
  if (!(await canAccessStudentBook(req.user, book))) throw forbidden("You don't have access to this book");
  await sendBookFile(res, book);
});

router.get("/:bookId", async (req) => {
  const book = await findById("student_books", intParam(req.params.bookId, "book_id"));
  if (!book) throw notFound("Book not found");
  if (!(await canAccessStudentBook(req.user, book))) throw forbidden("You don't have access to this book");
  return bookOut(book);
});

/** Soft-delete the book and every assignment of it. */
router.delete("/:bookId", async (req) => {
  teacherOnly(req.user, "Only teachers can delete books");
  const book = await findById("student_books", intParam(req.params.bookId, "book_id"));
  if (!book) throw notFound("Book not found");
  if (book.assigned_by_id !== req.user.id) throw forbidden("You can only delete books you uploaded");
  const n = await db("student_books").where({ assigned_by_id: req.user.id, file_path: book.file_path, is_active: ACTIVE() }).update(where("student_books", { is_active: false }));
  return { message: `Book deleted successfully. Removed ${n} copies/assignments.` };
});

/** Stream a stored book file as a download. */
export async function sendBookFile(res, book) {
  const name = `${String(book.title).replace(/[\\/:*?"<>|]/g, "_")}.${book.file_type}`;
  const local = !/^https?:\/\//.test(book.file_path) ? localPath(`/${book.file_path.replace(/^\/+/, "")}`) : null;
  if (local) return res.download(path.resolve(local), name);
  const buffer = await readStoredFile(book.file_path);
  res.attachment(name).type("application/octet-stream").send(buffer);
}

export default router;
