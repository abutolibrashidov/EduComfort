/** /gradebook — manual gradebook: levels per group, exam columns, student scores. */
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";
import { isTeacher, isAdminOrHigher, isPlatformOwner } from "../lib/permissions.js";
import { groupStudentIds } from "../services/groups.js";

const router = createRouter();
router.use(requireUser);

const LEVEL_FIELDS = ["id", "title", "description", "group_id", "passing_percentage", "expected_exams", "institution_id", "created_by_id", "is_active", "created_at"];
const EXAM_FIELDS = ["id", "level_id", "title", "max_score", "exam_date", "created_at"];
const SCORE_FIELDS = ["id", "exam_id", "student_id", "score", "comment", "created_at", "updated_at"];

/** The group's teacher, or an admin of the group's institution. */
function ensureCanEditGroup(group, user) {
  if (isPlatformOwner(user)) return;
  if (isTeacher(user) && group.teacher_id === user.id) return;
  if (isAdminOrHigher(user) && user.institution_id != null && user.institution_id === group.institution_id) return;
  throw forbidden("Not authorized");
}

async function ensureCanEditLevel(level, user) {
  if (isTeacher(user) && level.created_by_id === user.id) return;
  ensureCanEditGroup(await findById("groups", level.group_id), user);
}

function canViewGroup(group, user, isMember) {
  if (isPlatformOwner(user)) return true;
  if (isAdminOrHigher(user) && user.institution_id === group.institution_id) return true;
  if (isTeacher(user) && group.teacher_id === user.id) return true;
  return isMember;
}

router.post("/levels", async (req) => {
  if (!(isTeacher(req.user) || isAdminOrHigher(req.user))) throw forbidden("Not authorized");
  const d = validateBody(req.body, { title: "string", description: "string?", group_id: "int", passing_percentage: "numeric?", expected_exams: "int?" });
  const group = await findById("groups", Number(d.group_id));
  if (!group) throw notFound("Group not found");
  ensureCanEditGroup(group, req.user);
  const level = await insert("gradebook_levels", {
    institution_id: req.user.institution_id ?? group.institution_id,
    group_id: group.id,
    created_by_id: req.user.id,
    title: d.title,
    description: d.description ?? null,
    passing_percentage: d.passing_percentage != null ? Number(d.passing_percentage) : 60,
    expected_exams: d.expected_exams != null ? Number(d.expected_exams) : 5,
  });
  return pick(level, LEVEL_FIELDS);
});

router.get("/groups/:groupId/levels", async (req) => {
  const group = await findById("groups", intParam(req.params.groupId, "group_id"));
  if (!group) throw notFound("Group not found");
  const member = Boolean(await findOne("group_students", { group_id: group.id, student_id: req.user.id }));
  if (!canViewGroup(group, req.user, member)) throw forbidden("Not authorized to view this group's gradebook");

  const levels = hydrateAll("gradebook_levels", await db("gradebook_levels").where("group_id", group.id).orderBy("id"));
  const exams = levels.length ? hydrateAll("gradebook_exams", await db("gradebook_exams").whereIn("level_id", levels.map((l) => l.id)).orderBy("id")) : [];
  let scores = exams.length ? hydrateAll("gradebook_scores", await db("gradebook_scores").whereIn("exam_id", exams.map((e) => e.id))) : [];
  // Students see only their own scores
  if (req.user.role === "student") scores = scores.filter((s) => s.student_id === req.user.id);

  return levels.map((l) => ({
    ...pick(l, LEVEL_FIELDS),
    exams: exams
      .filter((e) => e.level_id === l.id)
      .map((e) => ({ ...pick(e, EXAM_FIELDS), scores: scores.filter((s) => s.exam_id === e.id).map((s) => pick(s, SCORE_FIELDS)) })),
  }));
});

router.post("/levels/:levelId/exams", async (req) => {
  const level = await findById("gradebook_levels", intParam(req.params.levelId, "level_id"));
  if (!level) throw notFound("Level not found");
  await ensureCanEditLevel(level, req.user);
  const d = validateBody(req.body, { title: "string", max_score: "numeric?", exam_date: "string?" });
  const exam = await insert("gradebook_exams", {
    level_id: level.id,
    title: d.title,
    max_score: d.max_score != null ? Number(d.max_score) : 100,
    exam_date: d.exam_date ? new Date(d.exam_date) : new Date(),
  });
  return pick(exam, EXAM_FIELDS);
});

/** Create or update scores for many students at once. */
router.post("/exams/:examId/scores", async (req) => {
  const exam = await findById("gradebook_exams", intParam(req.params.examId, "exam_id"));
  if (!exam) throw notFound("Exam not found");
  const level = await findById("gradebook_levels", exam.level_id);
  await ensureCanEditLevel(level, req.user);
  const { scores } = validateBody(req.body, { scores: "array" });

  const members = new Set(await groupStudentIds(level.group_id));
  const existing = new Map(hydrateAll("gradebook_scores", await db("gradebook_scores").where("exam_id", exam.id)).map((s) => [s.student_id, s]));
  const max = exam.max_score || 100;

  for (const s of scores) {
    const studentId = Number(s?.student_id);
    if (!members.has(studentId)) throw badRequest(`Student ${s?.student_id} is not in this group`);
    const score = Number(s.score);
    if (!Number.isFinite(score) || score < 0 || score > max) throw badRequest(`Score must be between 0 and ${max}`);
  }
  for (const s of scores) {
    const studentId = Number(s.student_id);
    const row = existing.get(studentId);
    if (row) await update("gradebook_scores", { id: row.id }, { score: Number(s.score), comment: s.comment ?? null });
    else await insert("gradebook_scores", { exam_id: exam.id, student_id: studentId, score: Number(s.score), comment: s.comment ?? null });
  }
  return hydrateAll("gradebook_scores", await db("gradebook_scores").where("exam_id", exam.id).orderBy("id")).map((s) => pick(s, SCORE_FIELDS));
});

router.get("/exams/:examId/details", async (req) => {
  const exam = await findById("gradebook_exams", intParam(req.params.examId, "exam_id"));
  if (!exam) throw notFound("Exam not found");
  const level = await findById("gradebook_levels", exam.level_id);
  const group = await findById("groups", level.group_id);
  if (!canViewGroup(group, req.user, false)) throw forbidden("Not authorized to view this exam");

  const scores = new Map(hydrateAll("gradebook_scores", await db("gradebook_scores").where("exam_id", exam.id)).map((s) => [s.student_id, s]));
  const students = await db("users as u").join("group_students as gs", "gs.student_id", "u.id").where("gs.group_id", group.id).select("u.id", "u.first_name", "u.last_name");
  const rows = students
    .map((st) => {
      const sc = scores.get(st.id);
      return {
        student_id: st.id,
        name: `${st.first_name} ${st.last_name || ""}`.trim(),
        score: sc ? sc.score : null,
        comment: sc ? sc.comment : "",
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { id: exam.id, title: exam.title, max_score: exam.max_score, passing_score: level.passing_percentage, level_title: level.title, students: rows };
});

export default router;
