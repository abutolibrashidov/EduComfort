/**
 * Google sign-in token verification. Accepts a Google ID token (JWT) or an OAuth
 * access token; both are checked with Google's tokeninfo endpoint and must be
 * issued to our GOOGLE_CLIENT_ID, otherwise another app's token could be replayed.
 */
import { settings } from "../config.js";
import { HttpError } from "../lib/errors.js";
import { logger } from "../lib/logger.js";

const TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";
const VALID_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);

export const googleEnabled = () => Boolean(settings.GOOGLE_CLIENT_ID);

const invalid = (detail = "Invalid Google token") => new HttpError(401, detail);

export async function verifyGoogleToken(token) {
  if (!googleEnabled()) throw new HttpError(503, "Google sign-in is not configured");
  if (!token || typeof token !== "string") throw invalid();

  const isIdToken = token.split(".").length === 3;
  let info;
  try {
    const url = `${TOKENINFO_URL}?${isIdToken ? "id_token" : "access_token"}=${encodeURIComponent(token)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (res.status !== 200) throw invalid();
    info = await res.json();
    if (info.aud !== settings.GOOGLE_CLIENT_ID && info.azp !== settings.GOOGLE_CLIENT_ID) {
      logger.warn("Google token rejected: audience mismatch");
      throw invalid();
    }
    if (isIdToken && !VALID_ISSUERS.has(info.iss)) throw invalid();
    if (String(info.email_verified).toLowerCase() !== "true" || !info.email) {
      throw invalid("Google account email is not verified");
    }
    // Access-token tokeninfo carries no profile fields, so fetch them
    if (!isIdToken) {
      const profile = await fetch(USERINFO_URL, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (profile.status === 200) info = { ...(await profile.json()), ...info };
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    logger.error(`Google token verification failed: ${err.message}`);
    throw new HttpError(502, "Could not reach Google");
  }

  const email = String(info.email).toLowerCase();
  return {
    sub: String(info.sub || ""),
    email,
    first_name: info.given_name || email.split("@")[0],
    last_name: info.family_name || "",
    picture: info.picture || null,
  };
}
