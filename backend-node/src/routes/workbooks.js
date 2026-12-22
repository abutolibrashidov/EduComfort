/** /workbooks/workbooks — file workbooks that students submit and teachers grade. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, updateById, remove } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optFloat, optInt, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner, isTeacher, requireRole, requireViewableUser } from "../lib/permissions.js";
import { saveUpload, deleteStored, uploader, extOf } from "../lib/storage.js";

const router = createRouter();
router.use(requireUser);

const ALLOWED = [".pdf", ".docx", ".doc", ".txt", ".pptx"];
const STAFF = ["teacher", "school_teacher", "admin", "super_admin", "school_owner", "school_principal", "institution_admin"];

/** Workbooks have no institution column; they belong to their creator's institution. */
function scoped(user) {
  let q = db("workbooks as w").join("users as c", "c.id", "w.created_by_id").select("w.*");
  if (!isPlatformOwner(user)) q = q.where("c.institution_id", user.institution_id);
  return q;
}

async function loadWorkbook(user, id) {
  const row = await scoped(user).where("w.id", id).first();
  if (!row) throw notFound("Workbook not found");
  return hydrateAll("workbooks", [row])[0];
}

function ensureOwner(user, w, message) {
  if (isTeacher(user) && w.created_by_id !== user.id) throw forbidden(message);
}

router.post("", uploader({ maxMb: 50 }).single("file"), async (req, res) => {
  requireRole(req.user, STAFF);
  const b = req.body || {};
  const subjectId = optInt(b.subject_id);
  if (!b.title || subjectId == null) throw validationError([[!b.title ? "title" : "subject_id", "Field required", "missing"]]);
  if (!req.file) throw validationError([["file", "Field required", "missing"]]);
  const ext = extOf(req.file.originalname);
  if (!ALLOWED.includes(ext)) throw badRequest(`File type '${ext}' not allowed. Allowed: ${ALLOWED.join(", ")}`);
  if (!(await findById("subjects", subjectId))) throw notFound("Subject not found");
  const url = await saveUpload(req.file, "workbooks");
  const w = await insert("workbooks", {
    title: b.title,
    description: b.description || null,
    subject_id: subjectId,
    created_by_id: req.user.id,
    level: b.level || null,
    total_tasks: optInt(b.total_tasks) ?? 0,
    max_points: optFloat(b.max_points) ?? 100,
    file_path: url,
    file_name: req.file.originalname || "unknown",
    file_type: ext,
    file_size: req.file.size,
    status: "draft",
  });
  return status(res, 201, w);
});

router.get("", async (req) => {
  let q = scoped(req.user);
  if (req.user.role === "student") q = q.where("w.status", "published");
  const subjectId = optInt(req.query.subject_id);
  if (subjectId) q = q.where("w.subject_id", subjectId);
  if (req.query.status) q = q.where("w.status", req.query.status);
  return hydrateAll("workbooks", await q.orderBy("w.created_at", "desc"));
});

// Literal paths before /:workbookId
router.get("/submissions/:submissionId", async (req) => {
  const s = await findById("workbook_submissions", intParam(req.params.submissionId, "submission_id"));
  if (!s) throw notFound("Submission not found");
  if (req.user.role === "student" && s.student_id !== req.user.id) throw forbidden("You can only view your own submissions");
  if (req.user.role !== "student") ensureOwner(req.user, await loadWorkbook(req.user, s.workbook_id), "You can only view submissions for your own workbooks");
  return s;
});

router.put("/submissions/:submissionId/grade", async (req) => {
  requireRole(req.user, STAFF);
  const s = await findById("workbook_submissions", intParam(req.params.submissionId, "submission_id"));
  if (!s) throw notFound("Submission not found");
  const w = await loadWorkbook(req.user, s.workbook_id);
  ensureOwner(req.user, w, "You can only grade submissions for your own workbooks");
  const d = validateBody(req.body, { score_obtained: "numeric", teacher_feedback: "string?" });
  const score = Number(d.score_obtained);
  if (score < 0 || score > (w.max_points || 0)) throw badRequest(`Score must be between 0 and ${w.max_points}`);
  const now = new Date();
  const g = await updateById("workbook_submissions", s.id, {
    score_obtained: score,
    max_score: w.max_points,
    percentage: w.max_points > 0 ? (score / w.max_points) * 100 : 0,
    teacher_feedback: d.teacher_feedback ?? null,
    status: "graded",
    graded_at: now,
    teacher_notified_at: now,
  });
  return { submission_id: g.id, student_id: g.student_id, score_obtained: g.score_obtained, max_score: g.max_score, percentage: g.percentage, teacher_feedback: g.teacher_feedback, graded_at: g.graded_at };
});

async function studentAccess(req, studentId) {
  if (req.user.role === "student" && req.user.id !== studentId) throw forbidden("You can only view your own submissions");
  await requireViewableUser(req.user, studentId);
}

router.get("/student/:studentId/submissions", async (req) => {
  const id = intParam(req.params.studentId, "student_id");
  await studentAccess(req, id);
  return hydrateAll("workbook_submissions", await db("workbook_submissions").where("student_id", id).orderBy("submitted_at", "desc"));
});

router.get("/student/:studentId/dashboard", async (req) => {
  const id = intParam(req.params.studentId, "student_id");
  await studentAccess(req, id);
  const subs = hydrateAll("workbook_submissions", await db("workbook_submissions").where("student_id", id));
  const graded = subs.filter((s) => s.percentage != null);
  return {
    total_workbooks: new Set(subs.map((s) => s.workbook_id)).size,
    completed_workbooks: subs.filter((s) => ["submitted", "graded"].includes(s.status)).length,
    pending_workbooks: subs.filter((s) => ["not_started", "in_progress"].includes(s.status)).length,
    graded_workbooks: subs.filter((s) => s.status === "graded").length,
    average_score: graded.length ? graded.reduce((a, s) => a + s.percentage, 0) / graded.length : null,
    recent_workbooks: [],
  };
});

router.get("/teacher/:teacherId/pending", async (req) => {
  requireRole(req.user, STAFF);
  const teacherId = intParam(req.params.teacherId, "teacher_id");
  if (isTeacher(req.user) && req.user.id !== teacherId) throw forbidden("You can only view your own submissions");
  await requireViewableUser(req.user, teacherId);
  const rows = await db("workbook_submissions")
    .whereIn("workbook_id", db("workbooks").where("created_by_id", teacherId).select("id"))
    .whereIn("status", ["submitted", "in_progress"])
    .orderBy("submitted_at", "asc");
  return hydrateAll("workbook_submissions", rows);
});

router.get("/:workbookId", async (req) => {
  const w = await loadWorkbook(req.user, intParam(req.params.workbookId, "workbook_id"));
  if (req.user.role === "student" && w.status !== "published") throw forbidden("You don't have access to this workbook");
  return w;
});

router.put("/:workbookId", async (req) => {
  requireRole(req.user, STAFF);
  const w = await loadWorkbook(req.user, intParam(req.params.workbookId, "workbook_id"));
  ensureOwner(req.user, w, "You can only update your own workbooks");
  const patch = {};
  for (const k of ["title", "description", "subject_id", "level", "total_tasks", "max_points", "status"]) if (req.body?.[k] !== undefined) patch[k] = req.body[k];
  if (patch.status && !["draft", "published", "archived"].includes(patch.status)) throw badRequest("Invalid status");
  if (patch.status === "published" && w.status !== "published") patch.published_at = new Date();
  return updateById("workbooks", w.id, patch);
});

router.delete("/:workbookId", async (req, res) => {
  requireRole(req.user, STAFF);
  const w = await loadWorkbook(req.user, intParam(req.params.workbookId, "workbook_id"));
  ensureOwner(req.user, w, "You can only delete your own workbooks");
  if (w.file_path) await deleteStored(w.file_path);
  await remove("workbook_submissions", { workbook_id: w.id });
  await remove("workbooks", { id: w.id });
  res.status(204).end();
});

router.post("/:workbookId/submit", async (req, res) => {
  requireRole(req.user, ["student"]);
  const w = await loadWorkbook(req.user, intParam(req.params.workbookId, "workbook_id"));
  if (w.status !== "published") throw forbidden("This workbook is not available for submission");
  const notes = req.body?.submission_notes ?? null;
  const now = new Date();
  const existing = await findOne("workbook_submissions", { workbook_id: w.id, student_id: req.user.id });
  if (existing) {
    return status(res, 201, await updateById("workbook_submissions", existing.id, { submission_notes: notes, status: "submitted", submitted_at: now, submitted_to_teacher: true, teacher_notified_at: null }));
  }
  return status(res, 201, await insert("workbook_submissions", {
    workbook_id: w.id, student_id: req.user.id, submission_notes: notes, status: "submitted", started_at: now, submitted_at: now, submitted_to_teacher: true,
  }));
});

router.get("/:workbookId/submissions", async (req) => {
  requireRole(req.user, STAFF);
  const w = await loadWorkbook(req.user, intParam(req.params.workbookId, "workbook_id"));
  ensureOwner(req.user, w, "You can only view submissions for your own workbooks");
  return hydrateAll("workbook_submissions", await db("workbook_submissions").where("workbook_id", w.id).orderBy("submitted_at", "desc"));
});

export default router;
