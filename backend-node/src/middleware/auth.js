import { findById } from "../db/index.js";
import { decodeAccessToken } from "../lib/security.js";
import { forbidden, unauthorized } from "../lib/errors.js";
import { recordActivity } from "../services/usage.js";

function bearer(req) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  return scheme?.toLowerCase() === "bearer" && token ? token : null;
}

async function resolveUser(token) {
  const payload = decodeAccessToken(token);
  if (!payload) return { error: unauthorized("Invalid token") };
  // Purpose-bound tokens (e.g. password reset links) are not session tokens
  const id = parseInt(payload.sub ?? payload.user_id, 10);
  if (!Number.isFinite(id) || payload.purpose) {
    return { error: unauthorized("Invalid token: missing user identifier") };
  }
  const user = await findById("users", id);
  if (!user) return { error: unauthorized("User not found") };
  if (!user.is_active) return { error: forbidden("AUTH_DEP: User account is inactive") };
  return { user, payload };
}

/** Requires a valid session token; sets req.user (hydrated users row). */
export async function requireUser(req, res, next) {
  try {
    const token = bearer(req);
    if (!token) throw unauthorized("Not authenticated");
    const { user, payload, error } = await resolveUser(token);
    if (error) throw error;
    req.user = user;
    req.tokenPayload = payload;
    recordActivity(user);
    next();
  } catch (err) {
    next(err);
  }
}

/** Sets req.user when a valid token is present, otherwise continues anonymously. */
export async function optionalUser(req, res, next) {
  try {
    const token = bearer(req);
    if (token) {
      const { user } = await resolveUser(token);
      if (user) req.user = user;
    }
    next();
  } catch (err) {
    next(err);
  }
}
