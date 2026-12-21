/** Port of app/security/permissions.py */
import { forbidden, notFound } from "./errors.js";
import { db, findById } from "../db/index.js";
import { Role } from "./roles.js";

export const roleOf = (user) => user?.role;

export function isPlatformOwner(user) {
  if (!user) return false;
  if (user.is_platform_admin) return true;
  return user.role === Role.PLATFORM_OWNER;
}

export function isSuperAdmin(user) {
  if (!user) return false;
  if (user.is_super_admin) return true;
  return [Role.SUPER_ADMIN, Role.SCHOOL_OWNER].includes(user.role);
}

export function isInstitutionAdmin(user) {
  return [Role.ADMIN, Role.INSTITUTION_ADMIN, Role.SCHOOL_PRINCIPAL, Role.SCHOOL_REGISTRAR].includes(user?.role);
}

export const isAdminOrHigher = (user) => isInstitutionAdmin(user) || isSuperAdmin(user);

export const isTeacher = (user) => [Role.TEACHER, Role.SCHOOL_TEACHER].includes(user?.role);

export const isStudent = (user) => user?.role === Role.STUDENT;

export const isSchoolLeadership = (user) => [Role.SCHOOL_OWNER, Role.SCHOOL_PRINCIPAL].includes(user?.role);

export function requirePlatformOwner(user) {
  if (!isPlatformOwner(user)) throw forbidden("This action requires platform owner privileges");
}

export function requireSuperAdmin(user) {
  if (!(isSuperAdmin(user) || isPlatformOwner(user))) throw forbidden("This action requires super admin privileges");
}

export function requireAdmin(user) {
  if (!(isAdminOrHigher(user) || isPlatformOwner(user))) throw forbidden("This action requires admin privileges");
}

export function requireRole(user, allowed) {
  if (isPlatformOwner(user)) return;
  if (!allowed.includes(user?.role)) {
    throw forbidden("This action requires one of the following roles: " + allowed.join(", "));
  }
}

export function checkInstitutionAccess(user, institutionId) {
  if (isPlatformOwner(user)) return true;
  if (institutionId == null) return false;
  return user.institution_id === Number(institutionId);
}

export function requireInstitutionAccess(user, institutionId) {
  if (!checkInstitutionAccess(user, institutionId)) {
    throw forbidden("You do not have access to this institution's data");
  }
}

export function canViewUser(requester, target) {
  if (isPlatformOwner(requester)) return true;
  if (requester.id === target.id) return true;
  if (isSuperAdmin(requester) || isInstitutionAdmin(requester) || isTeacher(requester) || requester.role === Role.STAFF) {
    return requester.institution_id != null && requester.institution_id === target.institution_id;
  }
  return false;
}

/**
 * The user `userId` when `requester` may see their records: themselves, staff of the same
 * institution, a parent linked to that student, or the platform owner. Otherwise 403 (404 if missing).
 * Use it on every route that takes a student/teacher id from the URL.
 */
export async function requireViewableUser(requester, userId) {
  const target = await findById("users", userId);
  if (!target) throw notFound("User not found");
  if (canViewUser(requester, target)) return target;
  if (requester?.role === Role.PARENT) {
    const link = await db("parent_students").where({ parent_id: requester.id, student_id: target.id }).first("id");
    if (link) return target;
  }
  throw forbidden("Access denied");
}
