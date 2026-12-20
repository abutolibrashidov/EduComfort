/** /admin/users — account management by institution admins, owners, staff and the platform owner. */
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, update, updateById, where, isSqlite } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt } from "../lib/params.js";
import { logger } from "../lib/logger.js";
import { requireUser } from "../middleware/auth.js";
import { hashPassword, numericPassword, randomToken } from "../lib/security.js";
import { recordAudit, revokeAllForUser } from "../services/authSessions.js";
import { Role, ALL_ROLES } from "../lib/roles.js";
import { isPlatformOwner, isSuperAdmin, isAdminOrHigher, isStudent, canViewUser, requirePlatformOwner, requireSuperAdmin } from "../lib/permissions.js";
import { generateAccessCode, formatAccessCode, CODE_ROLES } from "../services/accessCode.js";
import { userRead, userReadMany, cascadeDeleteUser, normalizePhone, generateStudentToken, deletedPhone } from "../services/users.js";
import { fullName } from "../lib/serialize.js";
import { setTeacherSubjects, syncStudentGroups } from "../services/groups.js";
import { classSize, enrollInClass } from "../services/school.js";

const TEACHER_ROLES = [Role.TEACHER, Role.SCHOOL_TEACHER];

/**
 * Teachers: subjects they teach. Students: groups to enroll into (this links them to the group's teacher),
 * or in a school their class (sinf).
 */
async function applyLinks(current, user, links) {
  if (links.subject_ids && TEACHER_ROLES.includes(user.role)) await setTeacherSubjects(user, links.subject_ids);
  if (links.group_ids && user.role === Role.STUDENT) await syncStudentGroups(current, user.id, links.group_ids);
  if (links.school_class_id != null && user.role === Role.STUDENT) {
    const cls = await findOne("school_classes", { id: links.school_class_id, institution_id: user.institution_id });
    if (!cls) throw notFound("Sinf topilmadi");
    if (await findOne("enrollments", { student_id: user.id, school_class_id: cls.id })) return;
    if ((await classSize(cls.id)) >= (cls.max_students ?? 30)) throw badRequest("Sinf to'lgan");
    await enrollInClass(cls, user.id);
  }
}

/** A user can only be placed in a branch of their own institution. */
async function requireOwnBranch(branchId, institutionId) {
  if (branchId == null) return;
  const branch = await findById("branches", branchId);
  if (!branch || (institutionId != null && branch.institution_id !== institutionId)) throw badRequest("Branch not found");
}

const router = createRouter();

// Who may assign which role. Roles not listed can be assigned by any user manager.
const PLATFORM_ROLES = [Role.PLATFORM_OWNER, Role.PLATFORM_ADMIN];
const OWNER_ROLES = [Role.SUPER_ADMIN, Role.SCHOOL_OWNER];
const ADMIN_ROLES = [Role.ADMIN, Role.INSTITUTION_ADMIN, Role.SCHOOL_PRINCIPAL, Role.SCHOOL_REGISTRAR];

/** Admins, institution owners, staff and the platform owner manage users. */
export function requireUserManager(user) {
  if (isPlatformOwner(user) || isAdminOrHigher(user) || user.role === Role.STAFF) return;
  throw forbidden("Access denied");
}

export function requireCanAssignRole(user, role) {
  if (isPlatformOwner(user)) return;
  if (PLATFORM_ROLES.includes(role)) throw forbidden("Cannot assign platform roles");
  if (OWNER_ROLES.includes(role) && !isSuperAdmin(user)) throw forbidden("Only the institution owner can assign this role");
  if (ADMIN_ROLES.includes(role) && !isAdminOrHigher(user)) throw forbidden("Only admins can assign this role");
}

/** Tenant isolation plus protection of higher-privileged accounts. */
export function requireCanManage(user, target) {
  if (isPlatformOwner(user)) return;
  if (user.institution_id == null || user.institution_id !== target.institution_id) {
    throw forbidden("Access denied: user belongs to a different institution");
  }
  if (isPlatformOwner(target)) throw forbidden("Access denied");
  if ((target.is_super_admin || OWNER_ROLES.includes(target.role)) && !isSuperAdmin(user)) {
    throw forbidden("Only the institution owner can modify this account");
  }
  if (ADMIN_ROLES.includes(target.role) && !isAdminOrHigher(user)) throw forbidden("Only admins can modify this account");
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STRING_LIMITS = {
  first_name: 100, last_name: 100, phone_number: 20, email: 255,
  parent_phone_number: 20, parent_name: 100, parent_telegram_chat_id: 50,
};

/** Validate a UserCreate / UserUpdate body in FastAPI's 422 format. */
function parseUserBody(body, { create }) {
  const b = body && typeof body === "object" ? body : {};
  const errors = [];
  const data = {};

  for (const [field, max] of Object.entries(STRING_LIMITS)) {
    if (b[field] === undefined) continue;
    const v = b[field];
    if (v === null) {
      if (create && (field === "first_name" || field === "phone_number")) errors.push([field, "Field required", "missing"]);
      else data[field] = null;
      continue;
    }
    if (typeof v !== "string") {
      errors.push([field, "Input should be a valid string", "string_type"]);
      continue;
    }
    if (v.length > max) errors.push([field, `String should have at most ${max} characters`, "string_too_long"]);
    data[field] = field === "email" ? v.trim() || null : v;
  }
  if (create) {
    if (!data.first_name) errors.push(["first_name", "String should have at least 1 character", "string_too_short"]);
    if (!data.phone_number || data.phone_number.length < 7) {
      errors.push(["phone_number", "String should have at least 7 characters", "string_too_short"]);
    }
  }
  if (data.email && !EMAIL_RE.test(data.email)) {
    errors.push(["email", "value is not a valid email address", "value_error"]);
  }
  if (data.phone_number) data.phone_number = normalizePhone(data.phone_number);
  if (data.parent_phone_number) data.parent_phone_number = normalizePhone(data.parent_phone_number);

  if (b.branch_id !== undefined) data.branch_id = b.branch_id === null ? null : optInt(b.branch_id);
  if (b.role !== undefined && b.role !== null) {
    if (!ALL_ROLES.includes(b.role)) errors.push(["role", `Input should be one of ${ALL_ROLES.map((r) => `'${r}'`).join(", ")}`, "enum"]);
    else data.role = b.role;
  } else if (create) data.role = Role.STUDENT;
  if (b.is_active !== undefined && b.is_active !== null) data.is_active = Boolean(b.is_active);
  else if (create) data.is_active = true;

  if (b.password !== undefined && b.password !== null && b.password !== "") {
    if (typeof b.password !== "string") errors.push(["password", "Input should be a valid string", "string_type"]);
    else if (b.password.length > 100) errors.push(["password", "String should have at most 100 characters", "string_too_long"]);
    else if (!create && b.password.length < 6) errors.push(["password", "String should have at least 6 characters", "string_too_short"]);
    else data.password = b.password;
  }

  if (b.school_class_id != null) {
    const id = optInt(b.school_class_id);
    if (id == null) errors.push(["school_class_id", "Input should be a valid integer", "int_type"]);
    else data.school_class_id = id;
  }

  for (const field of ["subject_ids", "group_ids"]) {
    if (b[field] === undefined || b[field] === null) continue;
    const ids = Array.isArray(b[field]) ? b[field].map((v) => optInt(v)) : null;
    if (!ids || ids.some((v) => v == null)) errors.push([field, "Input should be a valid list of integers", "list_type"]);
    else data[field] = ids;
  }

  if (errors.length) throw validationError(errors);
  return data;
}

/** Pull subject_ids / group_ids / school_class_id out of parsed body data (they are not users columns). */
function takeLinks(data) {
  const links = { subject_ids: data.subject_ids, group_ids: data.group_ids, school_class_id: data.school_class_id };
  delete data.subject_ids;
  delete data.group_ids;
  delete data.school_class_id;
  return links;
}

async function activeUser(id) {
  const user = await findOne("users", { id, is_active: true });
  if (!user) throw notFound("User not found");
  return user;
}

// Literal paths first, before /:userId
router.get("/super-admins/list", requireUser, async (req) => {
  requirePlatformOwner(req.user);
  const admins = hydrateAll("users", await db("users").where("role", "super_admin").orderBy("id"));
  return {
    total: admins.length,
    super_admins: admins.map((sa) => ({
      id: sa.id,
      name: `${sa.first_name} ${sa.last_name}`,
      email: sa.email,
      phone: sa.phone_number,
      is_active: sa.is_active,
      created_at: sa.created_at,
    })),
  };
});

async function listUsers(req) {
  const u = req.user;
  if (isStudent(u) || u.role === Role.PARENT) throw forbidden("Access denied");

  let q = db("users").where(where("users", { is_active: true }));
  if (!u.is_platform_admin) {
    q = u.institution_id ? q.where("institution_id", u.institution_id) : q.where("id", u.id);
    q = q.whereNot("role", Role.PLATFORM_OWNER);
  }
  const { role, search } = req.query;
  if (role) {
    // "teacher,school_teacher": one request for a page that lists several roles
    const roles = String(role).split(",").map((r) => r.trim()).filter(Boolean);
    const bad = roles.find((r) => !ALL_ROLES.includes(r));
    if (bad) throw badRequest(`Invalid role: ${bad}`);
    q = q.whereIn("role", roles);
  }
  const branchId = optInt(req.query.branch_id);
  if (branchId) {
    // A branch's people: assigned to it directly, or through its groups (as student or teacher)
    q = q.where((b) => {
      b.where("branch_id", branchId)
        .orWhereIn("id", db("groups as g").join("group_students as gs", "gs.group_id", "g.id").where("g.branch_id", branchId).select("gs.student_id"))
        .orWhereIn("id", db("groups").where("branch_id", branchId).whereNotNull("teacher_id").select("teacher_id"));
    });
  }
  if (search) {
    const like = `%${search}%`;
    const op = isSqlite ? "like" : "ilike";
    const digits = String(search).replace(/\D/g, "");
    q = q.where((b) => {
      for (const col of ["first_name", "last_name", "phone_number", "email", "access_code"]) b.orWhere(col, op, like);
      if (digits.length === 12) b.orWhere("access_code", digits);
    });
  }
  const skip = optInt(req.query.skip);
  const limit = optInt(req.query.limit);
  q = q.orderBy("id");
  if (skip) q = q.offset(skip);
  if (limit) q = q.limit(limit);
  return userReadMany(hydrateAll("users", await q));
}
router.get("/", requireUser, listUsers);
router.get("", requireUser, listUsers);

/** Issue access codes to existing students/teachers created before code sign-in. */
router.post("/generate-access-codes", requireUser, async (req) => {
  requireUserManager(req.user);
  let q = db("users").where(where("users", { is_active: true })).whereNull("access_code").whereIn("role", CODE_ROLES);
  if (!req.user.is_platform_admin && req.user.institution_id) q = q.where("institution_id", req.user.institution_id);
  const users = await q.select("id", "first_name", "last_name");
  const codes = [];
  for (const user of users) {
    const code = await generateAccessCode();
    await update("users", { id: user.id }, { access_code: code });
    codes.push({ id: user.id, name: fullName(user), access_code: code, formatted: formatAccessCode(code) });
  }
  return { generated: users.length, codes };
});

router.post("/rate-teacher", requireUser, async (req) => {
  const b = req.body || {};
  const teacherId = optInt(b.teacher_id);
  const rating = optInt(b.rating);
  if (teacherId == null || rating == null) {
    throw validationError([[teacherId == null ? "teacher_id" : "rating", "Field required", "missing"]]);
  }
  if (rating < 1 || rating > 5) throw badRequest("Rating must be between 1 and 5");
  const teacher = await db("users")
    .where("id", teacherId)
    .whereIn("role", ["teacher", "school_teacher", "admin", "super_admin"])
    .where(where("users", { is_active: true }))
    .first("id", "institution_id");
  if (!teacher) throw notFound("Teacher not found");
  // Ratings come from the teacher's own center; a student rates only a teacher of one of their groups
  if (!req.user.is_platform_admin && req.user.role !== "platform_owner" && teacher.institution_id !== req.user.institution_id) {
    throw forbidden("You can only rate teachers of your own center");
  }
  if (req.user.role === "student") {
    const teaches = await db("groups as g")
      .join("group_students as gs", "gs.group_id", "g.id")
      .where({ "g.teacher_id": teacherId, "gs.student_id": req.user.id })
      .first("g.id");
    if (!teaches) throw forbidden("You can only rate your own teachers");
  }

  const existing = await findOne("teacher_ratings", { rater_id: req.user.id, teacher_id: teacherId });
  if (existing) {
    await update("teacher_ratings", { id: existing.id }, { rating, comment: b.comment ?? null, created_at: new Date() });
    return { message: "Rating updated" };
  }
  await insert("teacher_ratings", { rater_id: req.user.id, teacher_id: teacherId, rating, comment: b.comment ?? null });
  return { message: "Rating submitted" };
});

async function createUser(req) {
  const current = req.user;
  requireUserManager(current);
  const data = parseUserBody(req.body, { create: true });
  const links = takeLinks(data);
  requireCanAssignRole(current, data.role);
  if (!isPlatformOwner(current) && !current.institution_id) throw forbidden("Access denied");

  // Only active users block a phone/email: deleted users have theirs mangled
  if (await findOne("users", { phone_number: data.phone_number, is_active: true })) {
    throw badRequest("Phone number already registered");
  }
  if (data.email && (await db("users").whereRaw("lower(email) = ?", [data.email.toLowerCase()]).where(where("users", { is_active: true })).first("id"))) {
    throw badRequest("Email already registered");
  }

  // Students and teachers sign in with an access code; their password is optional
  const raw = data.password || randomToken(24);
  if (data.password && data.password.length < 6) throw badRequest("Password must be at least 6 characters");
  delete data.password;

  if (!current.is_platform_admin && current.institution_id) data.institution_id = current.institution_id;
  else data.institution_id = optInt(req.body?.institution_id);
  await requireOwnBranch(data.branch_id, data.institution_id);

  if (CODE_ROLES.includes(data.role)) data.access_code = await generateAccessCode();
  if (data.role === Role.STUDENT) data.student_token = await generateStudentToken();

  const user = await insert("users", {
    ...data,
    password_hash: hashPassword(raw),
    is_super_admin: OWNER_ROLES.includes(data.role),
    user_type: "institution",
  });
  try {
    await applyLinks(current, user, links);
  } catch (err) {
    // A full or foreign group must not leave a half-saved account that blocks retrying with the same phone
    await cascadeDeleteUser(user.id).catch((e) => logger.error(`Rollback of user ${user.id} failed: ${e.message}`));
    throw err;
  }
  logger.info(`User ${user.id} (${user.role}) created by user_id=${current.id}`);
  return userRead(user);
}
router.post("/", requireUser, createUser);
router.post("", requireUser, createUser);

/** Replace a learner/teacher code (e.g. if it was shared by mistake). */
router.post("/:userId/regenerate-access-code", requireUser, async (req) => {
  const user = await activeUser(intParam(req.params.userId, "user_id"));
  requireUserManager(req.user);
  requireCanManage(req.user, user);
  if (!CODE_ROLES.includes(user.role)) throw badRequest("This user does not use an access code");
  const code = await generateAccessCode();
  await update("users", { id: user.id }, { access_code: code });
  return { id: user.id, access_code: code, formatted: formatAccessCode(code) };
});

/** Passwords the admin hands out are 8 digits: easy to type on a phone, read out or write down. */
const readablePassword = () => numericPassword();

/** Give a user a new password (shown once) so the admin can hand it over with their phone number. */
router.post("/:userId/reset-password", requireUser, async (req) => {
  const user = await activeUser(intParam(req.params.userId, "user_id"));
  requireUserManager(req.user);
  requireCanManage(req.user, user);

  const password = readablePassword();
  await update("users", { id: user.id }, { password_hash: hashPassword(password) });
  await revokeAllForUser(user.id);
  await recordAudit("password.changed", { req, user, actor: req.user });
  return { id: user.id, login: user.phone_number || user.email, password };
});

router.get("/:userId", requireUser, async (req) => {
  const user = await activeUser(intParam(req.params.userId, "user_id"));
  if (!canViewUser(req.user, user)) throw forbidden("Access denied: user belongs to a different institution");
  return userRead(user);
});

router.put("/:userId", requireUser, async (req) => {
  const id = intParam(req.params.userId, "user_id");
  const user = await activeUser(id);
  const data = parseUserBody(req.body, { create: false });
  const links = takeLinks(data);

  // Users may edit their own basic profile; anything else needs a user manager
  const selfEdit = user.id === req.user.id && !("role" in data) && !("is_active" in data) && !("branch_id" in data)
    && !links.subject_ids && !links.group_ids && links.school_class_id == null;
  if (!selfEdit) {
    requireUserManager(req.user);
    requireCanManage(req.user, user);
    if (data.role) requireCanAssignRole(req.user, data.role);
  }

  if (data.password) data.password_hash = hashPassword(data.password);
  delete data.password;
  if ("branch_id" in data) await requireOwnBranch(data.branch_id, user.institution_id);

  if (data.phone_number) {
    const clash = await db("users").where("phone_number", data.phone_number).whereNot("id", id).where(where("users", { is_active: true })).first("id");
    if (clash) throw badRequest("Phone number already in use");
  }
  if (data.email) {
    const clash = await db("users").whereRaw("lower(email) = ?", [data.email.toLowerCase()]).whereNot("id", id).where(where("users", { is_active: true })).first("id");
    if (clash) throw badRequest("Email already in use");
  }
  // A role change into or out of code sign-in issues the code it now needs
  if (data.role && CODE_ROLES.includes(data.role) && !user.access_code) data.access_code = await generateAccessCode();

  const updated = Object.keys(data).length ? await updateById("users", id, data) : user;
  await applyLinks(req.user, updated, links);
  if (data.password_hash) {
    // A password set by an admin signs the user out everywhere
    if (user.id !== req.user.id) await revokeAllForUser(user.id);
    await recordAudit("password.changed", { req, user, actor: req.user });
  }
  return userRead(updated);
});

/** Soft-delete immediately (freeing phone/email), then hard-delete in the background. */
router.delete("/:userId", requireUser, async (req) => {
  const id = intParam(req.params.userId, "user_id");
  if (id === req.user.id) throw badRequest("Cannot delete your own account");

  const user = await findById("users", id);
  // Idempotent: React StrictMode can fire DELETE twice
  if (!user || !user.is_active) return { message: "User deleted successfully", id, status: "already_deleted" };

  requireUserManager(req.user);
  requireCanManage(req.user, user);
  if (user.is_super_admin) throw badRequest("Cannot delete super admin");

  await update("users", { id }, {
    is_active: false,
    phone_number: deletedPhone(id, user.phone_number),
    email: user.email ? `${user.email}__deleted_${id}` : null,
    access_code: null,
  });
  setImmediate(() => cascadeDeleteUser(id).catch((err) => logger.error(`Background hard-delete of user ${id} failed: ${err.message}`)));
  return { message: "User deleted successfully", id };
});

router.post("/:userId/toggle-status", requireUser, async (req) => {
  const id = intParam(req.params.userId, "user_id");
  const user = await findById("users", id);
  if (!user) throw notFound("User not found");
  if (user.id === req.user.id) throw badRequest("Cannot change your own status");
  requireUserManager(req.user);
  requireCanManage(req.user, user);
  return userRead(await updateById("users", id, { is_active: !user.is_active }));
});

/** Increment profile view count (public). */
router.post("/:userId/view", async (req) => {
  const user = await activeUser(intParam(req.params.userId, "user_id"));
  await db("users").where("id", user.id).increment("profile_views", 1);
  return { views: (user.profile_views || 0) + 1 };
});

router.put("/:userId/promote-to-super-admin", requireUser, async (req) => {
  requireSuperAdmin(req.user);
  const user = await findById("users", intParam(req.params.userId, "user_id"));
  if (!user) throw notFound("User not found");
  requireCanManage(req.user, user);
  if (user.role === "super_admin") throw badRequest(`${user.first_name} is already a super admin`);
  await update("users", { id: user.id }, { role: "super_admin" });
  return {
    message: `User ${user.first_name} ${user.last_name} promoted to super admin`,
    user_id: user.id,
    new_role: "super_admin",
  };
});

router.put("/:userId/demote-from-super-admin", requireUser, async (req) => {
  requireSuperAdmin(req.user);
  const id = intParam(req.params.userId, "user_id");
  if (id === req.user.id) throw badRequest("Cannot demote yourself");
  const user = await findById("users", id);
  if (!user) throw notFound("User not found");
  requireCanManage(req.user, user);
  if (user.role !== "super_admin") throw badRequest(`${user.first_name} is not a super admin`);

  const newRole = req.query.new_role || "admin";
  const valid = ["admin", "teacher", "student", "staff"];
  if (!valid.includes(newRole)) throw badRequest(`Invalid role. Must be one of: ${valid.join(", ")}`);

  const patch = { role: newRole };
  if (CODE_ROLES.includes(newRole) && !user.access_code) patch.access_code = await generateAccessCode();
  await update("users", { id }, patch);
  return {
    message: `User ${user.first_name} ${user.last_name} demoted from ${user.role} to ${newRole}`,
    user_id: user.id,
    old_role: user.role,
    new_role: newRole,
  };
});

export default router;
