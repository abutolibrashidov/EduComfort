/** Refresh-token sessions, audit logging and SMS phone verification for /auth. */
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { db, findById, hydrate, insert, update } from "../db/index.js";
import { settings } from "../config.js";
import { HttpError, badRequest, unauthorized } from "../lib/errors.js";
import { logger } from "../lib/logger.js";
import { randomToken, sha256 } from "../lib/security.js";

export const PHONE_CODE_TTL_SECONDS = 5 * 60;
const PHONE_CODE_MAX_ATTEMPTS = 5;
const PHONE_CODE_RESEND_AFTER_MS = 60_000;
const PHONE_PROOF_TTL_SECONDS = 30 * 60;

function client(req) {
  if (!req) return { ip: null, user_agent: null };
  return { ip: req.ip || null, user_agent: String(req.headers["user-agent"] || "").slice(0, 255) || null };
}

// ─────────────────────────── Audit log ───────────────────────────

/** Store one audit event. A logging failure never breaks the request. */
export async function recordAudit(action, { req, user, actor, ...details } = {}) {
  try {
    await insert("audit_logs", {
      action,
      user_id: user?.id ?? null,
      actor_id: actor?.id ?? null,
      institution_id: user?.institution_id ?? null,
      ...client(req),
      details: Object.keys(details).length ? details : null,
    });
  } catch (err) {
    logger.error(`Audit log write failed for ${action}: ${err.message}`);
  }
}

// ─────────────────────────── Refresh tokens ───────────────────────────
// Only a SHA-256 hash is stored. Tokens rotate on every refresh; presenting an
// already-rotated token revokes its whole family, since it means it was copied.

export async function issueRefreshToken(user, req, family = null) {
  const raw = randomToken(48);
  await insert("refresh_tokens", {
    user_id: user.id,
    token_hash: sha256(raw),
    family: family || crypto.randomBytes(16).toString("hex"),
    expires_at: new Date(Date.now() + settings.REFRESH_TOKEN_EXPIRE_DAYS * 86_400_000),
    ...client(req),
  });
  return raw;
}

async function findRefresh(raw) {
  return hydrate("refresh_tokens", await db("refresh_tokens").where("token_hash", sha256(String(raw || ""))).first());
}

/** Swap a valid refresh token for a new one: [user, newRawToken]. */
export async function rotateRefreshToken(raw, req) {
  const invalid = unauthorized("Invalid refresh token");
  const record = await findRefresh(raw);
  if (!record) throw invalid;

  if (record.revoked_at) {
    await update("refresh_tokens", { family: record.family, revoked_at: null }, { revoked_at: new Date() });
    await recordAudit("refresh.reuse_detected", { req, user: await findById("users", record.user_id), family: record.family });
    throw invalid;
  }
  if (new Date(record.expires_at) <= new Date()) throw invalid;

  const user = await findById("users", record.user_id);
  if (!user || !user.is_active) throw invalid;

  await update("refresh_tokens", { id: record.id }, { revoked_at: new Date() });
  return [user, await issueRefreshToken(user, req, record.family)];
}

export async function revokeRefreshToken(raw) {
  const record = await findRefresh(raw);
  if (record && !record.revoked_at) await update("refresh_tokens", { id: record.id }, { revoked_at: new Date() });
  return record;
}

/** Sign the user out on every device (after a password change by someone else or a reset). */
export async function revokeAllForUser(userId) {
  await update("refresh_tokens", { user_id: userId, revoked_at: null }, { revoked_at: new Date() });
}

// ─────────────────────────── Phone verification ───────────────────────────

const codeHash = (phone, code) => crypto.createHmac("sha256", settings.SECRET_KEY).update(`${phone}:${code}`).digest("hex");

/** Create a 6-digit code for `phone` (already normalized) and return it for sending. */
export async function startPhoneVerification(phone) {
  const latest = hydrate("phone_verifications", await db("phone_verifications").where("phone_number", phone).orderBy("id", "desc").first());
  if (latest?.created_at && new Date(latest.created_at) > new Date(Date.now() - PHONE_CODE_RESEND_AFTER_MS)) {
    throw new HttpError(429, "Please wait before requesting a new code");
  }
  const code = String(crypto.randomInt(1_000_000)).padStart(6, "0");
  await insert("phone_verifications", {
    phone_number: phone,
    code_hash: codeHash(phone, code),
    attempts: 0,
    expires_at: new Date(Date.now() + PHONE_CODE_TTL_SECONDS * 1000),
    created_at: new Date(),
  });
  return code;
}

/** Validate the latest code for `phone` and return a short-lived proof token. */
export async function checkPhoneCode(phone, code) {
  const invalid = badRequest("Invalid or expired code");
  const record = hydrate(
    "phone_verifications",
    await db("phone_verifications").where("phone_number", phone).whereNull("verified_at").orderBy("id", "desc").first()
  );
  if (!record || new Date(record.expires_at) <= new Date() || record.attempts >= PHONE_CODE_MAX_ATTEMPTS) throw invalid;

  await update("phone_verifications", { id: record.id }, { attempts: record.attempts + 1 });
  const expected = Buffer.from(record.code_hash);
  const given = Buffer.from(codeHash(phone, String(code || "").trim()));
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) throw invalid;

  await update("phone_verifications", { id: record.id }, { verified_at: new Date() });
  return jwt.sign({ purpose: "phone_verified", phone }, settings.SECRET_KEY, {
    algorithm: settings.ALGORITHM,
    expiresIn: PHONE_PROOF_TTL_SECONDS,
  });
}

export function phoneProofMatches(token, phone) {
  if (!token) return false;
  try {
    const payload = jwt.verify(token, settings.SECRET_KEY, { algorithms: [settings.ALGORITHM] });
    return payload.purpose === "phone_verified" && payload.phone === phone;
  } catch {
    return false;
  }
}
