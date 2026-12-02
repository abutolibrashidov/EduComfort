/** /enrollments — school enrollments (student ↔ academic year ↔ grade level). */
import { createRouter, status } from "../lib/router.js";
import { db, findOne, hydrateAll, insert, updateById, remove } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, optInt, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";
import { isAdminOrHigher } from "../lib/permissions.js";
import { createStudentInvoice } from "../services/invoicing.js";

const router = createRouter();
router.use(requireUser);

const FIELDS = ["id", "student_id", "academic_year_id", "grade_level_id", "status", "institution_id"];

function adminOnly(user) {
  if (!isAdminOrHigher(user)) throw forbidden("Access denied");
}

router.post("/", async (req, res) => {
  adminOnly(req.user);
  const d = validateBody(req.body, { student_id: "int", academic_year_id: "int", grade_level_id: "int", status: "string?" });
  const institutionId = req.user.institution_id;
  if (!institutionId) throw badRequest("Must belong to an institution");
  if (!(await findOne("users", { id: Number(d.student_id), institution_id: institutionId }))) {
    throw notFound("Student not found in this institution");
  }
  const existing = await findOne("enrollments", {
    student_id: Number(d.student_id), academic_year_id: Number(d.academic_year_id), institution_id: institutionId, status: "active",
  });
  if (existing) throw badRequest("Student already has an active enrollment for this academic year");

  const enrollment = await insert("enrollments", {
    student_id: Number(d.student_id),
    academic_year_id: Number(d.academic_year_id),
    grade_level_id: Number(d.grade_level_id),
    institution_id: institutionId,
    status: d.status || "active",
  });
  await createStudentInvoice(enrollment.student_id, institutionId, { gradeLevelId: enrollment.grade_level_id });
  return status(res, 201, pick(enrollment, FIELDS));
});

router.get("/", async (req) => {
  adminOnly(req.user);
  let q = db("enrollments").where("institution_id", req.user.institution_id);
  for (const k of ["student_id", "academic_year_id", "grade_level_id"]) {
    const v = optInt(req.query[k]);
    if (v) q = q.where(k, v);
  }
  if (req.query.en_status) q = q.where("status", req.query.en_status);
  return hydrateAll("enrollments", await q.orderBy("id")).map((e) => pick(e, FIELDS));
});

router.put("/:enrollmentId", async (req) => {
  adminOnly(req.user);
  const e = await findOne("enrollments", { id: intParam(req.params.enrollmentId, "enrollment_id"), institution_id: req.user.institution_id });
  if (!e) throw notFound("Enrollment not found");
  const b = req.body || {};
  const patch = {};
  if (b.academic_year_id != null) patch.academic_year_id = optInt(b.academic_year_id);
  if (b.grade_level_id != null) patch.grade_level_id = optInt(b.grade_level_id);
  if (b.status != null) patch.status = String(b.status);
  return pick(await updateById("enrollments", e.id, patch), FIELDS);
});

router.delete("/:enrollmentId", async (req, res) => {
  if (!req.user.is_super_admin) throw forbidden("Super Admin only");
  const e = await findOne("enrollments", { id: intParam(req.params.enrollmentId, "enrollment_id"), institution_id: req.user.institution_id });
  if (!e) throw notFound("Enrollment not found");
  await remove("enrollments", { id: e.id });
  res.status(204).end();
});

export default router;
