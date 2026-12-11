import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { settings } from "../config.js";

// passlib's bcrypt hashes ($2b$12$...) verify unchanged with bcryptjs
export function verifyPassword(plain, hash) {
  if (!plain || !hash) return false;
  try {
    return bcrypt.compareSync(String(plain), hash);
  } catch {
    return false;
  }
}

export function hashPassword(plain) {
  return bcrypt.hashSync(String(plain), 12);
}

/** Same claims and expiry semantics as app/core/security.create_access_token. */
export function createAccessToken(data, expiresInMinutes = settings.ACCESS_TOKEN_EXPIRE_MINUTES) {
  const payload = { ...data };
  if (payload.user_id != null && payload.sub == null) payload.sub = String(payload.user_id);
  payload.exp = Math.floor(Date.now() / 1000) + Math.round(expiresInMinutes * 60);
  return jwt.sign(payload, settings.SECRET_KEY, { algorithm: settings.ALGORITHM, noTimestamp: true });
}

export function decodeAccessToken(token) {
  try {
    return jwt.verify(token, settings.SECRET_KEY, { algorithms: [settings.ALGORITHM] });
  } catch {
    return null;
  }
}

/** 8 digits for a password an admin hands out: no leading zero (Excel drops it), not 11111111 or 12345678. */
export function numericPassword() {
  for (;;) {
    let p = String(crypto.randomInt(1, 10));
    for (let i = 1; i < 8; i++) p += crypto.randomInt(10);
    if (/^(\d)\1+$/.test(p) || "0123456789".includes(p) || "9876543210".includes(p)) continue;
    return p;
  }
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function randomChoice(alphabet, length) {
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[crypto.randomInt(alphabet.length)];
  return out;
}

export function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}
