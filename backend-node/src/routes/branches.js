/** /branches — institution branches and assigning users to them. */
import { createRouter, status } from "../lib/router.js";
import { db, findOne, hydrateAll, insert, update, updateById, remove, where } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner, isAdminOrHigher } from "../lib/permissions.js";

const router = createRouter();
router.use(requireUser);

const BRANCH_FIELDS = ["id", "name", "address", "phone_number", "description", "is_active"];

function requireBranchAdmin(user) {
  if (isPlatformOwner(user)) return;
  if (!isAdminOrHigher(user) || !user.institution_id) throw forbidden("Access denied");
}

function parseBranch(body) {
  const d = validateBody(body, { name: "string", address: "string?", is_active: "bool?", phone_number: "string?", description: "string?" });
  return {
    name: d.name.trim(),
    address: d.address ?? null,
    is_active: d.is_active ?? true,
    phone_number: d.phone_number ?? null,
    description: d.description ?? null,
  };
}

async function withUsers(branches) {
  if (!branches.length) return [];
  const branchIds = branches.map((b) => b.id);
  const users = hydrateAll(
    "users",
    await db("users").whereIn("branch_id", branchIds).select("id", "first_name", "last_name", "phone_number", "email", "role", "is_active", "branch_id")
  );
  // People also belong to a branch through its groups: the group's teacher and its students
  const groupStudents = await db("groups as g").join("group_students as gs", "gs.group_id", "g.id")
    .whereIn("g.branch_id", branchIds).select("g.branch_id", "gs.student_id as id");
  const groupTeachers = await db("groups").whereIn("branch_id", branchIds).whereNotNull("teacher_id").select("branch_id", "teacher_id as id");
  const idsIn = (rows, branchId) => rows.filter((r) => r.branch_id === branchId).map((r) => r.id);
  const TEACHER_ROLES = ["teacher", "school_teacher"];

  const counted = branches.map((b) => {
    const list = users.filter((u) => u.branch_id === b.id);
    const students = new Set([...list.filter((u) => u.role === "student").map((u) => u.id), ...idsIn(groupStudents, b.id)]);
    const teachers = new Set([...list.filter((u) => TEACHER_ROLES.includes(u.role)).map((u) => u.id), ...idsIn(groupTeachers, b.id)]);
    return { b, list, students, teachers };
  });

  // Students and teachers added without a branch (the usual case in a one-branch center) belong to the
  // center's first branch, "Asosiy filial", instead of showing up nowhere as 0
  const instIds = [...new Set(branches.map((b) => b.institution_id).filter((id) => id != null))];
  if (instIds.length) {
    const mainOf = new Map();
    for (const r of await db("branches").whereIn("institution_id", instIds).orderBy("id").select("id", "institution_id")) {
      if (!mainOf.has(r.institution_id)) mainOf.set(r.institution_id, r.id);
    }
    // ...unless a group of some branch already places them there
    const viaGroups = new Set([
      ...(await db("groups as g").join("group_students as gs", "gs.group_id", "g.id").whereIn("g.institution_id", instIds).whereNotNull("g.branch_id").select("gs.student_id as id")).map((r) => r.id),
      ...(await db("groups").whereIn("institution_id", instIds).whereNotNull("branch_id").whereNotNull("teacher_id").select("teacher_id as id")).map((r) => r.id),
    ]);
    const loose = (await db("users")
      .whereIn("institution_id", instIds)
      .whereNull("branch_id")
      .whereIn("role", ["student", ...TEACHER_ROLES])
      .where(where("users", { is_active: true }))
      .select("id", "role", "institution_id")).filter((u) => !viaGroups.has(u.id));
    for (const c of counted) {
      if (mainOf.get(c.b.institution_id) !== c.b.id) continue;
      for (const u of loose) {
        if (u.institution_id === c.b.institution_id) (u.role === "student" ? c.students : c.teachers).add(u.id);
      }
    }
  }

  return counted.map(({ b, list, students, teachers }) => ({
    ...pick(b, BRANCH_FIELDS),
    student_count: students.size,
    teacher_count: teachers.size,
    users: list.map(({ branch_id, ...u }) => u),
  }));
}

router.post("", async (req, res) => {
  requireBranchAdmin(req.user);
  const data = parseBranch(req.body);
  data.institution_id = isPlatformOwner(req.user) ? req.body?.institution_id ?? req.user.institution_id ?? null : req.user.institution_id;
  if (await findOne("branches", { name: data.name, institution_id: data.institution_id })) {
    throw badRequest(`Branch with name '${data.name}' already exists`);
  }
  return status(res, 201, pick(await insert("branches", data), BRANCH_FIELDS));
});

router.get("", async (req) => {
  let q = db("branches").orderBy("id");
  if (!req.user.is_platform_admin) {
    if (!req.user.institution_id) return [];
    q = q.where("institution_id", req.user.institution_id);
  }
  return withUsers(hydrateAll("branches", await q));
});

router.post("/:branchId/assign-users", async (req) => {
  requireBranchAdmin(req.user);
  const branchId = intParam(req.params.branchId, "branch_id");
  const { user_ids } = validateBody(req.body, { user_ids: "array" });
  const branch = await findOne("branches", { id: branchId });
  if (!branch || (!isPlatformOwner(req.user) && branch.institution_id !== req.user.institution_id)) throw notFound("Branch not found");

  const ids = user_ids.map(Number).filter(Number.isInteger);
  // Only users of the branch's own institution can be assigned to it
  const updated = ids.length
    ? await db("users").whereIn("id", ids).where("institution_id", branch.institution_id).update({ branch_id: branchId })
    : 0;
  return {
    message: `Successfully assigned ${updated} users to branch`,
    branch_id: branchId,
    branch_name: branch.name,
    users_assigned: updated,
  };
});

async function scopedBranch(req, id) {
  const cond = { id };
  if (!isPlatformOwner(req.user)) {
    if (!req.user.institution_id) throw notFound("Branch not found");
    cond.institution_id = req.user.institution_id;
  }
  const branch = await findOne("branches", cond);
  if (!branch) throw notFound("Branch not found");
  return branch;
}

router.get("/:branchId", async (req) => {
  const branch = await scopedBranch(req, intParam(req.params.branchId, "branch_id"));
  return (await withUsers([branch]))[0];
});

router.put("/:branchId", async (req) => {
  requireBranchAdmin(req.user);
  const branch = await scopedBranch(req, intParam(req.params.branchId, "branch_id"));
  const data = parseBranch(req.body);
  if (data.name !== branch.name) {
    const clash = await db("branches").where({ name: data.name, institution_id: branch.institution_id }).whereNot("id", branch.id).first("id");
    if (clash) throw badRequest(`Branch '${data.name}' already exists`);
  }
  return pick(await updateById("branches", branch.id, data), BRANCH_FIELDS);
});

router.delete("/:branchId", async (req) => {
  requireBranchAdmin(req.user);
  const branch = await scopedBranch(req, intParam(req.params.branchId, "branch_id"));
  await update("users", { branch_id: branch.id }, { branch_id: null });
  await db("groups").where("branch_id", branch.id).update({ branch_id: null });
  await remove("branches", { id: branch.id });
  return { message: "Branch deleted successfully", id: branch.id };
});

export default router;
