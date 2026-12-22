/** /auth — sign-in (password, access code, Google, Telegram), registration, password reset. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, insert, insertMany, update, transaction } from "../db/index.js";
import { settings } from "../config.js";
import { HttpError, badRequest, forbidden, notFound, unauthorized } from "../lib/errors.js";
import { validateBody, intParam } from "../lib/params.js";
import { logger } from "../lib/logger.js";
import { kv } from "../lib/kv.js";
import { requireUser } from "../middleware/auth.js";
import { perMinute } from "../middleware/rateLimit.js";
import { verifyPassword, hashPassword, createAccessToken, decodeAccessToken, randomToken, sha256 } from "../lib/security.js";
import { isPlatformOwner, isSuperAdmin } from "../lib/permissions.js";
import { Role } from "../lib/roles.js";
import { googleEnabled, verifyGoogleToken } from "../services/google.js";
import * as telegramLogin from "../services/telegramLogin.js";
import { normalizeAccessCode, CODE_LENGTH, CODE_ROLES, generateAccessCode } from "../services/accessCode.js";
import { sendEmail, passwordResetEmail } from "../services/email.js";
import { sendSms } from "../services/sms.js";
import * as authSessions from "../services/authSessions.js";
import * as passwordReset from "../services/passwordReset.js";
import { botEnabled, botUsername } from "../services/telegramBot.js";
import {
  whereLogin,
  tokenResponse,
  userProfile,
  normalizePhone,
  generateStudentToken,
  splitFullName,
} from "../services/users.js";

import { assertSelfRegistrationOpen, assertInstitutionCapacity } from "../services/platformSettings.js";
const router = createRouter();

const passwordFingerprint = (user) => sha256(user.password_hash || "").slice(0, 16);

async function findByLogin(loginVal) {
  return whereLogin(db("users"), loginVal).first();
}

/** Find the user by email/phone and check the password; 401/403 like the original. */
async function authenticate(loginVal, password) {
  const value = String(loginVal || "").trim();
  // Per-account lock on top of the per-IP limit: student passwords are short and numeric
  if (await passwordReset.loginLocked(value)) throw new HttpError(429, "Too many failed attempts. Try again in 15 minutes.");
  const row = await findByLogin(value);
  if (!row) {
    logger.warn(`Login failed: user not found for '${value}'`);
    await passwordReset.noteLoginFailure(value);
    throw unauthorized("Invalid credentials");
  }
  const user = await findById("users", row.id);
  if (!verifyPassword(password, user.password_hash)) {
    logger.warn(`Login failed: password mismatch for '${value}'`);
    await passwordReset.noteLoginFailure(value);
    throw unauthorized("Invalid credentials");
  }
  if (!user.is_active) throw forbidden("Account is inactive");
  await passwordReset.clearLoginFailures(value);
  return user;
}

// Limits are per IP. A whole class often signs in from one school network,
// so they must allow a classroom-sized burst.
router.post("/login", perMinute(30), async (req) => {
  const data = validateBody(req.body, { login: "string", password: "string" });
  let user;
  try {
    user = await authenticate(data.login, data.password);
  } catch (err) {
    if (err instanceof HttpError) {
      await authSessions.recordAudit("login.failed", { req, login: data.login.trim().slice(0, 100), status: err.status });
    }
    throw err;
  }
  logger.info(`Login successful for user_id=${user.id}`);
  await authSessions.recordAudit("login.success", { req, user, method: "password" });
  return tokenResponse(user, req);
});

/** Code-only sign-in for students and teachers (admin-issued 12-digit code). */
router.post("/login-code", perMinute(60), async (req) => {
  const data = validateBody(req.body, { code: "string" });
  const code = normalizeAccessCode(data.code);
  if (code.length !== CODE_LENGTH) throw unauthorized("Invalid access code");
  const user = await findOne("users", { access_code: code, is_active: true });
  if (!user || !CODE_ROLES.includes(user.role)) {
    logger.warn(`Code login failed for code=${code}`);
    await authSessions.recordAudit("login.failed", { req, method: "code" });
    throw unauthorized("Invalid access code");
  }
  logger.info(`Code login successful for user_id=${user.id}`);
  await authSessions.recordAudit("login.success", { req, user, method: "code" });
  return tokenResponse(user, req);
});

/** OAuth2 password flow (form-encoded username/password), e.g. for API tools. */
router.post("/token", perMinute(5), async (req) => {
  const { username, password } = req.body || {};
  if (!username || !password) throw new HttpError(422, [{ loc: ["body", "username"], msg: "Field required", type: "missing" }]);
  const user = await authenticate(username, password);
  const { access_token, token_type } = await tokenResponse(user);
  return { access_token, token_type };
});

/** Trade a refresh token for a new access token. The refresh token rotates: use the new one next time. */
router.post("/refresh", perMinute(60), async (req) => {
  const data = validateBody(req.body, { refresh: "string" });
  const [user, refreshToken] = await authSessions.rotateRefreshToken(data.refresh, req);
  return { ...(await tokenResponse(user)), refresh_token: refreshToken };
});

/** End this device's session by revoking its refresh token. Always succeeds. */
router.post("/logout", async (req) => {
  const data = validateBody(req.body, { refresh: "string" });
  const record = await authSessions.revokeRefreshToken(data.refresh);
  if (record) await authSessions.recordAudit("logout", { req, user: await findById("users", record.user_id) });
  return { message: "Logged out" };
});

/** Public sign-up settings the registration form adapts to. */
router.get("/config", () => ({ phone_verification_required: settings.REQUIRE_PHONE_VERIFICATION }));

/** Text a 6-digit code to the number (valid 5 minutes, 5 tries, one new code per minute). */
router.post("/phone/send-code", perMinute(5), async (req) => {
  const data = validateBody(req.body, { phone_number: "string" });
  const phone = normalizeUzPhone(data.phone_number);
  if (!phone) throw badRequest("Invalid phone number");
  if (settings.ENVIRONMENT === "production" && !(settings.ESKIZ_EMAIL && settings.ESKIZ_PASSWORD)) {
    throw new HttpError(503, "SMS is not configured");
  }
  const code = await authSessions.startPhoneVerification(phone);
  // Without Eskiz credentials (local dev) sendSms only logs the text, code included
  if (!(await sendSms(phone, `EduComfort tasdiqlash kodi: ${code}. Kodni hech kimga bermang.`))) {
    throw new HttpError(503, "Could not send SMS");
  }
  return { message: "Code sent", expires_in: authSessions.PHONE_CODE_TTL_SECONDS };
});

/** Check the SMS code. Returns `phone_verification_token` to pass to /auth/register. */
router.post("/phone/verify", perMinute(20), async (req) => {
  const data = validateBody(req.body, { phone_number: "string", code: "string" });
  const phone = normalizeUzPhone(data.phone_number);
  if (!phone) throw badRequest("Invalid phone number");
  const token = await authSessions.checkPhoneCode(phone, data.code);
  return { verified: true, phone_verification_token: token };
});

/** Super Admin or Platform Owner can impersonate any user (institution-scoped for super admins). */
router.post("/impersonate/:userId", requireUser, async (req) => {
  const current = req.user;
  const owner = isPlatformOwner(current);
  if (!owner && !isSuperAdmin(current)) throw forbidden("Insufficient permissions to impersonate");

  const target = await findById("users", intParam(req.params.userId, "user_id"));
  if (!target) throw notFound("User not found");
  if (!owner) {
    if (target.institution_id !== current.institution_id) {
      throw forbidden("Cannot impersonate user from another institution");
    }
    if (isPlatformOwner(target)) throw forbidden("Cannot impersonate Platform Owner");
  }
  logger.warn(`Impersonation: user_id=${current.id} -> user_id=${target.id}`);
  await authSessions.recordAudit("impersonate", { req, user: target, actor: current });

  const profile = await userProfile(target);
  const access_token = createAccessToken({
    ...profile,
    sub: String(target.id),
    user_id: target.id,
    is_platform_admin: Boolean(target.is_platform_admin),
  });
  return {
    access_token,
    token_type: "bearer",
    user: {
      id: target.id,
      email: target.email,
      phone_number: target.phone_number,
      first_name: target.first_name,
      last_name: target.last_name,
      role: target.role,
    },
  };
});

// ───────────────────────── Google ─────────────────────────

router.get("/google/config", () => ({ enabled: googleEnabled(), client_id: settings.GOOGLE_CLIENT_ID }));

/**
 * Sign in with Google, matching an existing account by its verified email.
 * Unknown emails get 404 {code: "not_registered", ...} so the frontend can prefill registration.
 */
router.post("/google", perMinute(10), async (req) => {
  const data = validateBody(req.body, { token: "string" });
  const identity = await verifyGoogleToken(data.token);
  const row = await db("users").whereRaw("lower(email) = ?", [identity.email]).first();
  if (!row) {
    throw new HttpError(404, {
      code: "not_registered",
      email: identity.email,
      first_name: identity.first_name,
      last_name: identity.last_name,
    });
  }
  let user = await findById("users", row.id);
  if (!user.is_active) throw forbidden("Account is inactive");
  if (identity.picture && !user.avatar) {
    await update("users", { id: user.id }, { avatar: identity.picture });
    user = { ...user, avatar: identity.picture };
  }
  logger.info(`Google login successful for user_id=${user.id}`);
  await authSessions.recordAudit("login.success", { req, user, method: "google" });
  return tokenResponse(user, req);
});

// ───────────────────────── Telegram ─────────────────────────

router.get("/telegram/config", () => ({ enabled: telegramLogin.telegramLoginEnabled() }));

router.post("/telegram/start", perMinute(10), async () => {
  const session = telegramLogin.telegramLoginEnabled() ? await telegramLogin.startLogin() : null;
  if (!session) throw new HttpError(503, "Telegram sign-in is not configured");
  return session;
});

/** Poll a Telegram sign-in: pending, ok (with the token), not_registered or expired. */
router.get("/telegram/status/:nonce", async (req) => {
  const { nonce } = req.params;
  const state = await telegramLogin.readStatus(nonce);
  if (!state) return { status: "expired" };
  if (state.startsWith("pending:")) return { status: "pending" };
  await telegramLogin.consume(nonce);
  if (state === "not_registered") return { status: "not_registered" };

  const user = await findById("users", parseInt(state.split(":")[1], 10));
  if (!user || !user.is_active) throw forbidden("Account is inactive");
  logger.info(`Telegram login successful for user_id=${user.id}`);
  await authSessions.recordAudit("login.success", { req, user, method: "telegram" });
  return { status: "ok", ...(await tokenResponse(user, req)) };
});

// ───────────────────────── Registration ─────────────────────────

const MIN_PASSWORD_LENGTH = 8;
const MAX_BRANCHES_ON_SIGNUP = 20;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "+998XXXXXXXXX", or null when the value is not a valid Uzbek number. */
export function normalizeUzPhone(raw) {
  if (!raw || typeof raw !== "string") return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 9) digits = "998" + digits;
  return digits.length === 12 && digits.startsWith("998") ? "+" + digits : null;
}

function cleanEmail(raw) {
  if (!raw || typeof raw !== "string" || !raw.trim()) return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 255 || !EMAIL_RE.test(email)) throw badRequest("Invalid email address");
  return email;
}

/** Which of phone/email already belong to an account (older rows may lack the "+"). */
async function taken(trx, phone, email) {
  return {
    phone: phone ? Boolean(await trx("users").whereIn("phone_number", [phone, phone.replace(/^\+/, "")]).first("id")) : false,
    email: email ? Boolean(await trx("users").whereRaw("lower(email) = ?", [email]).first("id")) : false,
  };
}

const collapse = (s) => String(s ?? "").split(/\s+/).filter(Boolean).join(" ");

async function uniqueSubdomain(trx, name) {
  const base = String(name).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40) || "inst" + Math.floor(Date.now() / 1000);
  let subdomain = base;
  for (let i = 1; await trx("institutions").where("subdomain", subdomain).first("id"); i++) {
    subdomain = `${base}${i}`;
  }
  return subdomain;
}

/** A new school starts with the current academic year, grades 1-11 and four terms (chorak). */
async function seedSchool(trx, institutionId) {
  const now = new Date();
  // The school year starts in September: in Jan-Jul we are still in last year's
  const y = now.getUTCMonth() + 1 >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const year = await insert(
    "academic_years",
    { institution_id: institutionId, name: `${y}-${y + 1}`, start_date: `${y}-09-01`, end_date: `${y + 1}-06-30`, is_active: true },
    trx
  );
  await insertMany(
    "grade_levels",
    Array.from({ length: 11 }, (_, i) => ({ institution_id: institutionId, name: `${i + 1}-sinf`, sequence: i + 1 })),
    trx
  );
  const terms = [
    ["1-chorak", 1, `${y}-09-01`, `${y}-10-31`],
    ["2-chorak", 2, `${y}-11-05`, `${y}-12-28`],
    ["3-chorak", 3, `${y + 1}-01-10`, `${y + 1}-03-20`],
    ["4-chorak", 4, `${y + 1}-04-01`, `${y + 1}-05-25`],
  ];
  await insertMany(
    "terms",
    terms.map(([name, sequence, start_date, end_date]) => ({
      institution_id: institutionId,
      academic_year_id: year.id,
      name,
      sequence,
      start_date,
      end_date,
      is_active: sequence === 1,
    })),
    trx
  );
}

/** Lets the sign-up form flag a taken phone/email before the last step. */
router.post("/register/check", perMinute(20), async (req) => {
  const data = req.body && typeof req.body === "object" ? req.body : {};
  const phone = data.phone_number ? normalizeUzPhone(data.phone_number) : null;
  let email = null;
  try {
    email = cleanEmail(data.email);
  } catch {
    email = null;
  }
  const t = await taken(db, phone, email);
  const out = {};
  if (data.phone_number) out.phone = !phone ? "invalid" : t.phone ? "taken" : "available";
  if (data.email) out.email = !email ? "invalid" : t.email ? "taken" : "available";
  return out;
});

/**
 * Self-service sign-up.
 *  - role "super_admin": a center/school owner; creates the institution with its branches
 *    and, for schools, the academic year, grades and terms — all in one transaction
 *  - role "student": an individual learner, linked to an institution by its admin later
 * Every other role is created by an institution admin. Error details are stable strings
 * the frontend maps to form fields.
 */
router.post("/register", perMinute(5), async (req, res) => {
  const data = req.body && typeof req.body === "object" ? req.body : {};
  const role = data.role || "student";
  if (!["student", "super_admin"].includes(role)) throw forbidden("This role cannot be self-registered");
  await assertSelfRegistrationOpen();
  if (role === "super_admin") await assertInstitutionCapacity();

  let fullName = collapse(data.full_name);
  let password = data.password;
  const institutionType = String(data.institution_type || "CENTER").toUpperCase();
  if (!["CENTER", "SCHOOL"].includes(institutionType)) throw badRequest("institution_type must be CENTER or SCHOOL");

  if (!data.phone_number) throw badRequest("Phone number required");
  const phone = normalizeUzPhone(data.phone_number);
  if (!phone) throw badRequest("Invalid phone number");
  if (settings.REQUIRE_PHONE_VERIFICATION && !authSessions.phoneProofMatches(data.phone_verification_token, phone)) {
    throw badRequest("Phone number not verified");
  }
  let email = cleanEmail(data.email);

  // Google sign-up: the verified Google email replaces any typed one and the
  // password becomes optional (the account can always sign in with Google).
  if (data.google_token) {
    const identity = await verifyGoogleToken(data.google_token);
    email = identity.email.trim().toLowerCase();
    if (!fullName) fullName = `${identity.first_name} ${identity.last_name}`.trim();
    if (!password) password = randomToken(32);
  }

  if (fullName.length < 2 || fullName.length > 150) throw badRequest("Full name required");
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) throw badRequest("Password too short");
  if (password.length > 128) throw badRequest("Password too long");

  let instName = null;
  let region = null;
  let branchCount = 1;
  if (role === "super_admin") {
    instName = collapse(data.institution_name);
    if (instName.length < 2 || instName.length > 200) throw badRequest("Institution name required");
    region = collapse(data.region).slice(0, 120) || null;
    branchCount = Math.max(1, Math.min(parseInt(data.branch_count, 10) || 1, MAX_BRANCHES_ON_SIGNUP));
  }

  const [firstName, lastName] = splitFullName(fullName);

  // Institution, branches, school defaults and the owner: all or nothing
  const user = await transaction(async (trx) => {
    const t = await taken(trx, phone, email);
    if (t.phone) throw badRequest("Phone number already registered");
    if (t.email) throw badRequest("Email already registered");

    let institutionId = null;
    if (role === "super_admin") {
      const inst = await insert(
        "institutions",
        {
          name: instName,
          brand_name: instName,
          subdomain: await uniqueSubdomain(trx, instName),
          institution_type: institutionType,
          address: region,
          contact_phone: phone,
          contact_email: email,
        },
        trx
      );
      institutionId = inst.id;
      // The owner renames these later in Filiallar
      await insertMany(
        "branches",
        Array.from({ length: branchCount }, (_, i) => ({
          institution_id: inst.id,
          name: i === 0 ? "Asosiy filial" : `${i + 1}-filial`,
          address: region,
          phone_number: i === 0 ? phone : null,
          is_active: true,
        })),
        trx
      );
      if (institutionType === "SCHOOL") await seedSchool(trx, institutionId);
    }

    return insert(
      "users",
      {
        email,
        phone_number: phone,
        password_hash: hashPassword(password),
        first_name: firstName,
        last_name: lastName,
        role,
        institution_id: institutionId,
        is_active: true,
        is_super_admin: role === "super_admin",
        is_platform_admin: false,
        user_type: role === "student" ? "individual" : "institution",
        student_token: role === "student" ? await generateStudentToken(trx) : null,
        access_code: role === "student" ? await generateAccessCode(trx) : null,
      },
      trx
    );
  });

  logger.info(`User registered: id=${user.id} role=${role} institution=${user.institution_id}`);
  await authSessions.recordAudit("register", { req, user, role });
  const tokens = await tokenResponse(user, req);
  return status(res, 201, { message: "User registered successfully", ...tokens });
});

/** Register a PARENT (or reuse an existing parent account) and link them to a student by student_token. */
router.post("/register-parent", perMinute(5), async (req) => {
  const data = req.body && typeof req.body === "object" ? req.body : {};
  const token = data.student_token;
  const email = typeof data.email === "string" && data.email.trim() ? data.email.trim() : null;
  const phone = data.phone_number ? normalizePhone(data.phone_number) : null;
  const password = data.password;
  const relationship = data.relationship || "Parent";

  if (!token) throw badRequest("Student Token is required");
  if (!phone && !email) throw badRequest("Phone or Email required");
  if (!password) throw badRequest("Password required");

  const student = await findOne("users", { student_token: String(token).toUpperCase() });
  if (!student) throw notFound("Invalid Student Token. Please check with the school.");

  const existingRow = await db("users")
    .where((b) => {
      if (phone) b.orWhere("phone_number", phone);
      if (email) b.orWhereRaw("lower(email) = ?", [email.toLowerCase()]);
    })
    .first("id");

  let parent;
  if (existingRow) {
    parent = await findById("users", existingRow.id);
    if (parent.role !== Role.PARENT) throw badRequest("User already exists with a different role.");
    // Linking to an existing parent account requires that account's password
    if (!verifyPassword(password, parent.password_hash)) throw unauthorized("Invalid credentials");
  } else {
    if (String(password).length < 6) throw badRequest("Password must be at least 6 characters");
    const [firstName, lastName] = splitFullName(data.full_name);
    parent = await insert("users", {
      email,
      phone_number: phone || email,
      password_hash: hashPassword(password),
      first_name: firstName || "Parent",
      last_name: lastName,
      role: Role.PARENT,
      institution_id: student.institution_id,
      is_active: true,
    });
  }

  const link = await findOne("parent_students", { parent_id: parent.id, student_id: student.id });
  if (!link) {
    await insert("parent_students", { parent_id: parent.id, student_id: student.id, relationship_type: relationship });
  }
  return { message: "Parent account registered and linked successfully" };
});

// ───────────────────────── Current user ─────────────────────────

router.get("/me", requireUser, async (req) => {
  const u = req.user;
  return {
    ...(await userProfile(u)),
    is_platform_admin: Boolean(u.is_platform_admin),
    student_token: u.student_token,
  };
});

/** Basic info, recent attendance and grades for every child linked to this parent. */
router.get("/me/children", requireUser, async (req) => {
  if (req.user.role !== Role.PARENT) throw forbidden("Only parents can access this endpoint");

  const links = await db("parent_students").where("parent_id", req.user.id);
  const results = [];
  for (const link of links) {
    const student = await findById("users", link.student_id);
    if (!student) continue;

    let currentGrade = "N/A";
    const activeYear = await findOne("academic_years", { institution_id: student.institution_id, is_active: true });
    if (activeYear) {
      const enrollment = await findOne("enrollments", {
        student_id: student.id,
        academic_year_id: activeYear.id,
        status: "active",
      });
      if (enrollment?.grade_level_id) {
        const grade = await findById("grade_levels", enrollment.grade_level_id);
        if (grade) currentGrade = grade.name;
      }
    }

    const attendance = await db("attendance as a")
      .leftJoin("groups as g", "g.id", "a.group_id")
      .where("a.student_id", student.id)
      .orderBy("a.date", "desc")
      .limit(10)
      .select("a.date", "a.status", "g.name as group_name");
    const grades = await db("grades as gr")
      .leftJoin("groups as g", "g.id", "gr.group_id")
      .where("gr.student_id", student.id)
      .orderBy("gr.date", "desc")
      .limit(10)
      .select("gr.date", "gr.value", "gr.weight", "g.name as group_name");

    const attendanceStatus = { PRESENT: "present", ABSENT: "absent", LATE: "late", EXCUSED: "excused" };
    results.push({
      id: student.id,
      first_name: student.first_name,
      last_name: student.last_name,
      avatar: student.avatar,
      relationship: link.relationship_type,
      current_grade_level: currentGrade,
      attendance: attendance.map((a) => ({
        date: String(a.date).slice(0, 10),
        status: attendanceStatus[a.status] || a.status,
        group_name: a.group_name || "N/A",
      })),
      grades: grades.map((g) => ({
        date: String(g.date).slice(0, 10),
        value: g.value,
        weight: g.weight,
        group_name: g.group_name || "N/A",
      })),
    });
  }
  return results;
});

// ───────────────────────── Password reset ─────────────────────────

/** Email a reset link. Always 200 so it cannot be used to discover accounts. */
router.post("/forgot-password", perMinute(3), async (req) => {
  const data = validateBody(req.body, { login: "string" });
  const row = await findByLogin(data.login.trim());
  const user = row ? await findById("users", row.id) : null;

  if (user?.email) {
    const resetToken = createAccessToken(
      { sub: String(user.id), purpose: "password_reset", pwf: passwordFingerprint(user) },
      60
    );
    const resetUrl = `${settings.FRONTEND_URL}/reset-password?token=${resetToken}`;
    await sendEmail(user.email, "EduComfort — Password Reset", passwordResetEmail(resetUrl, user.first_name || "User"));
    logger.info(`Password reset email sent to user_id=${user.id}`);
    await authSessions.recordAudit("password.reset_requested", { req, user });
  } else {
    logger.warn(`Password reset requested for unknown login: '${data.login}'`);
  }
  return { message: "If an account with that email exists, a reset link has been sent." };
});

/** Whether a one-time link from the bot (?rt=) can still be used. Says nothing about the account. */
router.post("/reset-password/check", perMinute(20), async (req) => {
  const { reset_token: raw } = req.body || {};
  return { valid: Boolean(await passwordReset.findUsableToken(raw)) };
});

/** Where an institution leader resets their password: the bot's deep link, when the bot is on. */
router.get("/password-reset/telegram", async () => {
  const username = botEnabled() ? await botUsername() : null;
  return { enabled: Boolean(username), url: username ? `https://t.me/${username}?start=${passwordReset.START_PARAM}` : null };
});

/**
 * "Telegram is not working": a request the platform owner reviews by hand. Same answer whatever
 * was sent, so it cannot be used to check whether a number is registered.
 */
router.post("/password-reset/request", perMinute(3), async (req) => {
  const d = validateBody(req.body, { full_name: "string", phone_number: "string", institution_name: "string?", note: "string?" });
  const phone = normalizePhone(d.phone_number);
  const name = d.full_name.trim().slice(0, 120);
  if (!name || phone.replace(/\D/g, "").length < 9) throw badRequest("Ism va telefon raqamini to'g'ri kiriting");
  // A few requests per number a day; extra ones are accepted silently and dropped
  if ((await kv.incr(`pwreset_req:${phone}`, 86_400)) <= 3) {
    const row = await insert("password_reset_requests", {
      full_name: name,
      phone_number: phone,
      institution_name: d.institution_name?.trim().slice(0, 160) || null,
      note: d.note?.trim().slice(0, 1000) || null,
      status: "pending",
      ip: req.ip || null,
    });
    await insert("platform_notifications", {
      title: "Parolni tiklash so'rovi",
      message: `${name} (${phone})${d.institution_name ? ` — ${d.institution_name.trim().slice(0, 160)}` : ""} parolni tiklashni so'radi.`,
      notification_type: "warning",
      is_read: false,
      created_at: new Date(),
    }).catch(() => {});
    await authSessions.recordAudit("password.reset_request_created", { req, request_id: row.id });
  }
  return { message: "So'rov qabul qilindi. Platforma xodimi siz bilan bog'lanadi." };
});

router.post("/reset-password", perMinute(5), async (req) => {
  // One-time link from the Telegram bot
  if (req.body?.reset_token) {
    const d = validateBody(req.body, { reset_token: "string", new_password: "string" });
    if (d.new_password.length < passwordReset.MIN_PASSWORD) throw badRequest(`Password must be at least ${passwordReset.MIN_PASSWORD} characters`);
    const userId = await passwordReset.resetWithToken(d.reset_token, d.new_password);
    if (!userId) {
      await authSessions.recordAudit("password.reset_link_rejected", { req });
      throw badRequest("Invalid or expired reset token");
    }
    const user = await findById("users", userId);
    await authSessions.recordAudit("password.reset", { req, user, method: "telegram_link" });
    logger.info(`Password reset via Telegram link for user_id=${userId}`);
    return { message: "Password updated successfully. You can now log in." };
  }

  const data = validateBody(req.body, { token: "string", new_password: "string" });
  const badToken = badRequest("Invalid or expired reset token");

  const payload = decodeAccessToken(data.token);
  if (!payload || payload.purpose !== "password_reset" || !payload.sub) throw badToken;

  const user = await findById("users", parseInt(payload.sub, 10));
  // pwf ties the link to the current password, so it stops working once used
  if (!user || payload.pwf !== passwordFingerprint(user)) throw badToken;
  if (data.new_password.length < 8) throw badRequest("Password must be at least 8 characters");

  await update("users", { id: user.id }, { password_hash: hashPassword(data.new_password) });
  // A new password ends every existing session
  await authSessions.revokeAllForUser(user.id);
  await authSessions.recordAudit("password.reset", { req, user });
  logger.info(`Password reset successful for user_id=${user.id}`);
  return { message: "Password updated successfully. You can now log in." };
});

export default router;
