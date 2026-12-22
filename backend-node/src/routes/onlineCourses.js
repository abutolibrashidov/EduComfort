/** /online-course/online-courses — online courses: modules, lessons, live classes, assignments, enrollment. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, updateById, transaction } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner, isTeacher, requireRole, requireViewableUser } from "../lib/permissions.js";

const router = createRouter();
router.use(requireUser);

const STAFF = ["teacher", "school_teacher", "admin", "super_admin", "school_owner", "school_principal", "institution_admin"];
const COURSE_TYPES = ["self_paced", "live", "hybrid"];
const LEVELS = ["beginner", "intermediate", "advanced"];
const STATUSES = ["draft", "active", "completed", "archived"];
const EDITABLE = ["title", "description", "subject_id", "course_type", "difficulty_level", "status", "duration_weeks", "start_date", "end_date", "max_students", "is_paid", "price", "currency", "image_url", "language", "prerequisites", "learning_outcomes"];

/** Courses belong to their instructor's institution. */
function scoped(user) {
  let q = db("online_courses as c").join("users as i", "i.id", "c.instructor_id").select("c.*");
  if (!isPlatformOwner(user)) q = q.where("i.institution_id", user.institution_id);
  return q;
}

async function loadCourse(req) {
  const row = await scoped(req.user).where("c.id", intParam(req.params.courseId, "course_id")).first();
  if (!row) throw notFound("Course not found");
  return hydrateAll("online_courses", [row])[0];
}

async function ownCourse(req, message = "You can only edit your own courses") {
  requireRole(req.user, STAFF);
  const course = await loadCourse(req);
  if (isTeacher(req.user) && course.instructor_id !== req.user.id) throw forbidden(message);
  return course;
}

function parseCourse(body, { create }) {
  const b = body && typeof body === "object" ? body : {};
  if (create && !b.title) throw validationError([["title", "Field required", "missing"]]);
  const out = {};
  for (const k of EDITABLE) if (b[k] !== undefined) out[k] = b[k];
  if (out.course_type && !COURSE_TYPES.includes(out.course_type)) throw validationError([["course_type", `Input should be ${COURSE_TYPES.join(", ")}`, "enum"]]);
  if (out.difficulty_level && !LEVELS.includes(out.difficulty_level)) throw validationError([["difficulty_level", `Input should be ${LEVELS.join(", ")}`, "enum"]]);
  if (out.status && !STATUSES.includes(out.status)) throw validationError([["status", `Input should be ${STATUSES.join(", ")}`, "enum"]]);
  for (const k of ["prerequisites", "learning_outcomes"]) if (Array.isArray(out[k])) out[k] = out[k].join("\n");
  return out;
}

router.post("", async (req, res) => {
  requireRole(req.user, STAFF);
  const data = parseCourse(req.body, { create: true });
  if (data.subject_id && !(await findById("subjects", Number(data.subject_id)))) throw notFound("Subject not found");
  return status(res, 201, await insert("online_courses", { ...data, instructor_id: req.user.id }));
});

router.get("", async (req) => {
  let q = scoped(req.user);
  if (req.user.role === "student") q = q.where("c.status", "active");
  return hydrateAll("online_courses", await q.orderBy("c.created_at", "desc"));
});

router.get("/student/:studentId/dashboard", async (req) => {
  const id = intParam(req.params.studentId, "student_id");
  if (req.user.role === "student" && req.user.id !== id) throw forbidden("Cannot view other students' dashboard");
  await requireViewableUser(req.user, id);
  const rows = hydrateAll(
    "student_enrollments",
    await db("student_enrollments as e").join("online_courses as c", "c.id", "e.course_id").where("e.student_id", id).select("e.*", "c.title as course_title")
  );
  const scores = rows.map((e) => e.overall_score).filter((s) => s != null);
  const active = rows.filter((e) => e.status === "active").length;
  return {
    total_enrolled: rows.length,
    active_courses: active,
    completed_courses: rows.filter((e) => e.status === "completed").length,
    in_progress_count: active,
    average_score: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    enrolled_courses: rows.map((e) => ({ course_id: e.course_id, title: e.course_title, status: e.status, completion_percentage: e.completion_percentage })),
  };
});

router.get("/:courseId", async (req) => {
  const course = await loadCourse(req);
  if (req.user.role === "student" && course.status !== "active") throw forbidden("Course not available");
  const modules = hydrateAll("course_modules", await db("course_modules").where("course_id", course.id).orderBy("module_number"));
  const lessons = modules.length ? hydrateAll("course_lessons", await db("course_lessons").whereIn("module_id", modules.map((m) => m.id)).orderBy("lesson_number")) : [];
  return { ...course, modules: modules.map((m) => ({ ...m, lessons: lessons.filter((l) => l.module_id === m.id) })) };
});

router.put("/:courseId", async (req) => {
  const course = await ownCourse(req);
  const patch = parseCourse(req.body, { create: false });
  if (patch.status === "active" && course.status !== "active") patch.published_at = new Date();
  return updateById("online_courses", course.id, patch);
});

router.post("/:courseId/modules", async (req, res) => {
  const course = await ownCourse(req);
  const d = validateBody(req.body, { module_number: "int", title: "string", description: "string?" });
  return status(res, 201, await insert("course_modules", { course_id: course.id, module_number: Number(d.module_number), order_sequence: Number(d.module_number), title: d.title, description: d.description ?? null }));
});

router.post("/:courseId/modules/:moduleId/lessons", async (req, res) => {
  const course = await ownCourse(req);
  const module = await findOne("course_modules", { id: intParam(req.params.moduleId, "module_id"), course_id: course.id });
  if (!module) throw notFound("Module not found");
  const d = validateBody(req.body, { lesson_number: "int", title: "string", description: "string?", lesson_content: "string?", video_url: "string?", duration_minutes: "int?" });
  return status(res, 201, await insert("course_lessons", {
    module_id: module.id, lesson_number: Number(d.lesson_number), order_sequence: Number(d.lesson_number), title: d.title,
    description: d.description ?? null, lesson_content: d.lesson_content ?? null, video_url: d.video_url ?? null, duration_minutes: d.duration_minutes ?? null,
  }));
});

router.post("/:courseId/enroll", async (req, res) => {
  requireRole(req.user, ["student"]);
  const course = await loadCourse(req);
  if (course.status !== "active") throw forbidden("Course is not available for enrollment");
  if (await findOne("student_enrollments", { course_id: course.id, student_id: req.user.id })) throw badRequest("Already enrolled in this course");
  if ((course.enrolled_count || 0) >= (course.max_students || 0)) throw badRequest("Course is full");
  const enrollment = await transaction(async (trx) => {
    const totalModules = Number((await trx("course_modules").where("course_id", course.id).count({ c: "*" }).first())?.c || 0);
    const totalLessons = Number((await trx("course_lessons").whereIn("module_id", trx("course_modules").where("course_id", course.id).select("id")).count({ c: "*" }).first())?.c || 0);
    const totalAssignments = Number((await trx("course_assignments").where("course_id", course.id).count({ c: "*" }).first())?.c || 0);
    const e = await insert("student_enrollments", { course_id: course.id, student_id: req.user.id, status: "active", total_lessons: totalLessons }, trx);
    await insert("student_course_progress", { enrollment_id: e.id, total_modules: totalModules, total_lessons: totalLessons, total_assignments: totalAssignments }, trx);
    await trx("online_courses").where("id", course.id).increment("enrolled_count", 1);
    return e;
  });
  return status(res, 201, enrollment);
});

router.get("/:courseId/students", async (req) => {
  const course = await ownCourse(req, "You can only view your own course students");
  return hydrateAll("student_enrollments", await db("student_enrollments").where("course_id", course.id).orderBy("enrollment_date"));
});

router.post("/:courseId/live-classes", async (req, res) => {
  const course = await ownCourse(req, "You can only schedule classes for your own courses");
  const d = validateBody(req.body, { title: "string", description: "string?", class_date: "string", duration_minutes: "int?", meeting_platform: "string?", meeting_url: "string?" });
  return status(res, 201, await insert("live_classes", {
    course_id: course.id, title: d.title, description: d.description ?? null, class_date: new Date(d.class_date), duration_minutes: d.duration_minutes ?? 60,
    meeting_platform: d.meeting_platform ?? null, meeting_url: d.meeting_url ?? null,
  }));
});

router.get("/:courseId/live-classes", async (req) => {
  const course = await loadCourse(req);
  return hydrateAll("live_classes", await db("live_classes").where("course_id", course.id).orderBy("class_date"));
});

router.post("/:courseId/assignments", async (req, res) => {
  const course = await ownCourse(req, "You can only create assignments for your own courses");
  const d = validateBody(req.body, { title: "string", description: "string?", instructions: "string?", assignment_type: "string?", points_possible: "numeric?", due_date: "string", allow_late_submission: "bool?", late_penalty_percentage: "numeric?" });
  const a = await insert("course_assignments", {
    course_id: course.id, title: d.title, description: d.description ?? null, instructions: d.instructions ?? null, assignment_type: d.assignment_type || "general",
    points_possible: d.points_possible != null ? Number(d.points_possible) : 100, due_date: new Date(d.due_date),
    allow_late_submission: d.allow_late_submission ?? true, late_penalty_percentage: d.late_penalty_percentage != null ? Number(d.late_penalty_percentage) : 10,
  });
  await db("student_course_progress").whereIn("enrollment_id", db("student_enrollments").where("course_id", course.id).select("id")).increment("total_assignments", 1);
  return status(res, 201, a);
});

router.post("/:courseId/assignments/:assignmentId/submit", async (req, res) => {
  requireRole(req.user, ["student"]);
  const course = await loadCourse(req);
  const enrollment = await findOne("student_enrollments", { course_id: course.id, student_id: req.user.id });
  if (!enrollment) throw forbidden("Not enrolled in this course");
  const a = await findOne("course_assignments", { id: intParam(req.params.assignmentId, "assignment_id"), course_id: course.id });
  if (!a) throw notFound("Assignment not found");
  const done = await db("assignment_submissions").where({ assignment_id: a.id, student_id: req.user.id }).whereIn("submission_status", ["submitted", "graded"]).first("id");
  if (done) throw badRequest("Assignment already submitted");
  const now = new Date();
  const late = a.due_date ? now > new Date(a.due_date) : false;
  if (late && a.allow_late_submission === false) throw badRequest("The due date has passed");
  const d = validateBody(req.body, { submission_text: "string?" });
  const s = await insert("assignment_submissions", { assignment_id: a.id, student_id: req.user.id, submission_text: d.submission_text ?? null, submitted_date: now, submission_status: "submitted", is_late: late });
  await db("student_course_progress").where("enrollment_id", enrollment.id).increment("assignments_submitted", 1);
  return status(res, 201, s);
});

router.get("/:courseId/assignments/:assignmentId/submissions", async (req) => {
  const course = await ownCourse(req, "You can only view your own course submissions");
  const a = await findOne("course_assignments", { id: intParam(req.params.assignmentId, "assignment_id"), course_id: course.id });
  if (!a) throw notFound("Assignment not found");
  return hydrateAll("assignment_submissions", await db("assignment_submissions").where("assignment_id", a.id).orderBy("submitted_date"));
});

/** Grade a submission; a late one loses the assignment's late penalty. */
router.put("/:courseId/assignments/:assignmentId/submissions/:submissionId/grade", async (req) => {
  const course = await ownCourse(req, "You can only grade submissions for your own courses");
  const a = await findOne("course_assignments", { id: intParam(req.params.assignmentId, "assignment_id"), course_id: course.id });
  if (!a) throw notFound("Assignment not found");
  const s = await findOne("assignment_submissions", { id: intParam(req.params.submissionId, "submission_id"), assignment_id: a.id });
  if (!s) throw notFound("Submission not found");
  const d = validateBody(req.body, { score_earned: "numeric", teacher_feedback: "string?" });
  let score = Number(d.score_earned);
  if (score < 0 || score > a.points_possible) throw badRequest(`Score must be between 0 and ${a.points_possible}`);
  if (s.is_late && a.late_penalty_percentage) score = score * (1 - a.late_penalty_percentage / 100);
  const percentage = a.points_possible > 0 ? (score / a.points_possible) * 100 : 0;
  await update("assignment_submissions", { id: s.id }, { score_earned: score, percentage, teacher_feedback: d.teacher_feedback ?? null, submission_status: "graded", graded_date: new Date(), graded_by_id: req.user.id });

  // Enrollment score: mean of the student's graded assignments in this course
  const enrollment = await findOne("student_enrollments", { course_id: course.id, student_id: s.student_id });
  if (enrollment) {
    const graded = hydrateAll(
      "assignment_submissions",
      await db("assignment_submissions").where({ student_id: s.student_id, submission_status: "graded" }).whereIn("assignment_id", db("course_assignments").where("course_id", course.id).select("id"))
    );
    const avg = graded.length ? graded.reduce((x, g) => x + (g.percentage || 0), 0) / graded.length : null;
    await update("student_enrollments", { id: enrollment.id }, { overall_score: avg, last_activity_date: new Date() });
    await db("student_course_progress").where("enrollment_id", enrollment.id).update({ average_assignment_score: avg });
  }
  return { status: "success", score_earned: score, percentage };
});

router.get("/:courseId/my-progress", async (req) => {
  requireRole(req.user, ["student"]);
  const course = await loadCourse(req);
  const enrollment = await findOne("student_enrollments", { course_id: course.id, student_id: req.user.id });
  if (!enrollment) throw notFound("Not enrolled in this course");
  const progress = await findOne("student_course_progress", { enrollment_id: enrollment.id });
  if (!progress) throw notFound("Progress record not found");
  return progress;
});

export default router;
