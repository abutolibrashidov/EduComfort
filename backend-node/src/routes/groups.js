/** /admin/groups — center groups (and school classes stored as groups) with their students. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, updateById, where, enumValue, ilike, remove } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt, paging } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner, isAdminOrHigher } from "../lib/permissions.js";
import { groupRead, groupReadMany, groupStudents } from "../services/groups.js";
import { createStudentInvoice } from "../services/invoicing.js";

const router = createRouter();
router.use(requireUser);

const GROUP_STATUSES = ["upcoming", "active", "completed", "cancelled"];
const GROUP_LEVELS = ["beginner", "elementary", "pre_intermediate", "intermediate", "upper_intermediate", "advanced"];
const EDITABLE = [
  "name", "subject_id", "teacher_id", "branch_id", "level", "status", "days_of_week", "start_time",
  "end_time", "start_date", "end_date", "max_students", "is_active", "academic_year_id", "monthly_fee",
];

function parseGroup(body, { create }) {
  const b = body && typeof body === "object" ? body : {};
  const errors = [];
  const out = {};
  for (const k of EDITABLE) if (b[k] !== undefined) out[k] = b[k];

  if (create && (!out.name || typeof out.name !== "string")) errors.push(["name", "Field required", "missing"]);
  if (out.name !== undefined && out.name !== null && String(out.name).length > 150) errors.push(["name", "String should have at most 150 characters", "string_too_long"]);
  for (const k of ["subject_id", "teacher_id", "branch_id", "academic_year_id", "max_students"]) {
    if (out[k] === undefined || out[k] === null) continue;
    const n = optInt(out[k]);
    if (n === null) errors.push([k, "Input should be a valid integer", "int_type"]);
    else out[k] = n;
  }
  if (out.level != null && out.level !== "") {
    const level = String(out.level).toLowerCase();
    if (!GROUP_LEVELS.includes(level)) errors.push(["level", `Input should be one of ${GROUP_LEVELS.join(", ")}`, "enum"]);
    else out.level = level;
  } else if (out.level === "") out.level = null;
  if (out.status != null) {
    const s = String(out.status).toLowerCase();
    if (!GROUP_STATUSES.includes(s)) errors.push(["status", `Input should be one of ${GROUP_STATUSES.join(", ")}`, "enum"]);
    else out.status = s;
  }
  if (errors.length) throw validationError(errors);
  if (create) {
    out.status ??= "active";
    out.is_active ??= true;
    out.max_students ??= 30;
  }
  return out;
}

router.get("/stats/summary", async (req) => {
  const scope = (q) => (isPlatformOwner(req.user) ? q : q.where("institution_id", req.user.institution_id));
  const n = async (q) => Number((await scope(q).count({ c: "*" }).first())?.c || 0);
  const total = await n(db("groups"));
  const active = await n(db("groups").where("status", enumValue("groups", "status", "active")));
  const upcoming = await n(db("groups").where("status", enumValue("groups", "status", "upcoming")));
  return { total, active, upcoming, completed: Math.max(0, total - active - upcoming) };
});

async function listGroups(req) {
  const u = req.user;
  const { skip, limit } = paging(req.query, { limit: 100, max: 1000 });
  let q = db("groups").where(where("groups", { is_active: true }));
  if (!isPlatformOwner(u)) {
    if (u.institution_id) q = q.where("institution_id", u.institution_id);
    else if (u.role === "student") q = q.whereIn("id", db("group_students").where("student_id", u.id).select("group_id"));
    else return [];
  }
  for (const k of ["subject_id", "teacher_id", "branch_id"]) {
    const v = optInt(req.query[k]);
    if (v) q = q.where(k, v);
  }
  if (req.query.status) q = q.where("status", enumValue("groups", "status", req.query.status));
  if (req.query.search) q = q.whereRaw(...ilike("name", req.query.search));
  return groupReadMany(hydrateAll("groups", await q.orderBy("id").offset(skip).limit(limit)));
}
router.get("", listGroups);

router.post("", async (req, res) => {
  const u = req.user;
  if (!(isPlatformOwner(u) || isAdminOrHigher(u) || u.role === "teacher")) throw forbidden("Not authorized to create groups");
  const institutionId = u.institution_id;
  if (!institutionId && !isPlatformOwner(u)) throw forbidden("Must belong to an institution");
  const data = parseGroup(req.body, { create: true });

  if (data.subject_id != null && !(await findById("subjects", data.subject_id))) throw notFound("Subject not found");
  if (data.teacher_id != null) {
    const t = await findById("users", data.teacher_id);
    if (!t || (!isPlatformOwner(u) && institutionId && t.institution_id !== institutionId)) {
      throw notFound("Teacher not found or belongs to a different institution");
    }
  }
  if (data.branch_id != null) {
    const br = await findById("branches", data.branch_id);
    if (!br || (!isPlatformOwner(u) && institutionId && br.institution_id !== institutionId)) {
      throw notFound("Branch not found or belongs to a different institution");
    }
  }
  const group = await insert("groups", { ...data, institution_id: institutionId, current_students: 0 });
  return status(res, 201, await groupRead(group));
});

async function scopedGroup(req, id, { studentFallback = false } = {}) {
  const u = req.user;
  let q = db("groups").where("id", id);
  if (!isPlatformOwner(u)) {
    if (u.institution_id) q = q.where("institution_id", u.institution_id);
    else if (studentFallback) q = q.whereIn("id", db("group_students").where("student_id", u.id).select("group_id"));
    else throw forbidden("Access denied");
  }
  const row = await q.first();
  if (!row) throw notFound("Group not found");
  return findById("groups", row.id);
}

router.get("/:groupId", async (req) => {
  return groupRead(await scopedGroup(req, intParam(req.params.groupId, "group_id"), { studentFallback: true }));
});

router.put("/:groupId", async (req) => {
  const group = await scopedGroup(req, intParam(req.params.groupId, "group_id"));
  const data = parseGroup(req.body, { create: false });
  if (data.teacher_id != null && !isPlatformOwner(req.user) && req.user.institution_id) {
    const t = await findOne("users", { id: data.teacher_id, institution_id: req.user.institution_id });
    if (!t) throw forbidden("Teacher not found or belongs to a different institution");
  }
  return groupRead(await updateById("groups", group.id, data));
});

/** Soft delete. */
router.delete("/:groupId", async (req) => {
  if (!(isAdminOrHigher(req.user) || isPlatformOwner(req.user))) throw forbidden("Access denied");
  const group = await scopedGroup(req, intParam(req.params.groupId, "group_id"));
  await update("groups", { id: group.id }, { is_active: false });
  return { message: "Group deleted successfully" };
});

// ───────────────────────── students ─────────────────────────

async function managedGroup(req) {
  if (!isAdminOrHigher(req.user) && !isPlatformOwner(req.user)) throw forbidden("Not enough permissions");
  const group = await findById("groups", intParam(req.params.groupId, "group_id"));
  if (!group) throw notFound("Group not found");
  if (!isPlatformOwner(req.user) && group.institution_id !== req.user.institution_id) {
    throw forbidden("Group belongs to a different institution");
  }
  return group;
}

async function refreshCount(groupId) {
  const c = Number((await db("group_students").where("group_id", groupId).count({ c: "*" }).first())?.c || 0);
  await update("groups", { id: groupId }, { current_students: c });
  return c;
}

/** Add a student; their monthly payment day is the enrollment day, and this month's fee is created. */
router.post("/:groupId/students", async (req, res) => {
  const group = await managedGroup(req);
  const studentId = optInt(req.body?.student_id);
  if (studentId == null) throw validationError([["student_id", "Field required", "missing"]]);
  const student = await findById("users", studentId);
  if (!student) throw notFound("Student not found");
  if (!isPlatformOwner(req.user) && student.institution_id !== group.institution_id) {
    throw forbidden("Student belongs to a different institution");
  }
  if (await findOne("group_students", { group_id: group.id, student_id: studentId })) throw badRequest("Student already in this group");
  const current = Number((await db("group_students").where("group_id", group.id).count({ c: "*" }).first())?.c || 0);
  if (current >= (group.max_students ?? 30)) throw badRequest("Group is full");

  const now = new Date();
  const paymentDay = Math.min(now.getUTCDate(), 28); // clamp for February
  const enrollment = await insert("group_students", { group_id: group.id, student_id: studentId, is_active: true, payment_day: paymentDay });
  await refreshCount(group.id);

  const inst = await findById("institutions", group.institution_id);
  const fee = Number(enrollment.custom_monthly_fee || group.monthly_fee || inst?.default_monthly_fee || 0);
  const month = now.getUTCMonth() + 1;
  const year = now.getUTCFullYear();
  const dueDate = `${year}-${String(month).padStart(2, "0")}-${String(paymentDay).padStart(2, "0")}`;

  const existingFee = await findOne("monthly_fees", { student_id: studentId, group_id: group.id, month, year });
  if (!existingFee) {
    await insert("monthly_fees", {
      student_id: studentId, institution_id: group.institution_id, group_id: group.id,
      amount: fee, month, year, due_date: dueDate, status: "pending",
    });
  } else if (inst?.institution_type === "CENTER") {
    await createStudentInvoice(studentId, group.institution_id, { groupId: group.id });
  }
  return status(res, 201, {
    message: "Student added successfully",
    payment_day: paymentDay,
    monthly_fee_created: !existingFee,
    due_date: dueDate,
  });
});

router.delete("/:groupId/students/:studentId", async (req) => {
  const group = await managedGroup(req);
  const studentId = intParam(req.params.studentId, "student_id");
  if (!(await findById("users", studentId))) throw notFound("Student not found");
  const removed = await remove("group_students", { group_id: group.id, student_id: studentId });
  if (!removed) throw badRequest("Student is not in this group");
  await refreshCount(group.id);
  return { message: "Student removed successfully" };
});

router.get("/:groupId/students", async (req) => {
  const group = await findById("groups", intParam(req.params.groupId, "group_id"));
  if (!group) throw notFound("Group not found");
  const u = req.user;
  if (!isPlatformOwner(u)) {
    const member = await findOne("group_students", { group_id: group.id, student_id: u.id });
    if (!member && (u.role === "student" || group.institution_id !== u.institution_id)) throw forbidden("Access denied");
  }
  return groupStudents(group.id);
});

router.get("/:groupId/fees", async (req) => {
  const group = await managedGroup(req);
  const rows = await db("monthly_fees as f")
    .leftJoin("users as u", "u.id", "f.student_id")
    .where("f.group_id", group.id)
    .orderBy([{ column: "f.year", order: "desc" }, { column: "f.month", order: "desc" }])
    .select("f.*", "u.first_name", "u.last_name", "u.phone_number");
  return hydrateAll("monthly_fees", rows).map((f) => ({
    id: f.id,
    student_id: f.student_id,
    student: f.first_name !== null && f.first_name !== undefined
      ? { id: f.student_id, first_name: f.first_name, last_name: f.last_name, phone_number: f.phone_number || "" }
      : null,
    amount: f.amount,
    month: f.month,
    year: f.year,
    status: f.status,
    due_date: f.due_date || null,
    paid_at: f.paid_at || null,
    payment_id: f.payment_id,
    notes: f.notes,
  }));
});

export default router;
