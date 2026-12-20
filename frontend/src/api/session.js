import axios from "axios";
import { API_BASE_URL } from "./config";

// Where the signed-in session lives. The refresh token outlives the 60-minute
// access token and is swapped for a new pair by POST /auth/refresh.
const TOKEN_KEY = "sp_token";
const USER_KEY = "sp_user";
const REFRESH_KEY = "sp_refresh_token";

// Keys set while an admin is viewing the app as someone else
const IMPERSONATION_KEYS = ["admin_token", "sp_platform_token"];

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
  remove: (k) => { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } },
};

// Saves what /auth/login, /auth/register, /auth/google, ... return.
// A collapsed sidebar is kept only within one sign-in: every new sign-in opens with it expanded
export function resetPanelLayout() {
  try { localStorage.removeItem("pn_sidebar_collapsed"); } catch { /* storage unavailable */ }
}

export function saveSession(data) {
  if (!data?.access_token) return;
  store.set(TOKEN_KEY, data.access_token);
  if (data.user) store.set(USER_KEY, JSON.stringify(data.user));
  if (data.refresh_token) store.set(REFRESH_KEY, data.refresh_token);
}

export function clearSession() {
  [TOKEN_KEY, USER_KEY, REFRESH_KEY, ...IMPERSONATION_KEYS, "sp_platform_user", "admin_user", "admin_refresh_token"].forEach(store.remove);
  resetPanelLayout();
  // "View as" state must not survive sign-out either
  try {
    ["impersonatedStudentId", "impersonatedTeacherId", "impersonatedStaffId"].forEach((k) => sessionStorage.removeItem(k));
  } catch { /* storage unavailable */ }
  // AI chats belong to the signed-out user; don't leave them for the next one
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith("edu_ai_")).forEach((k) => sessionStorage.removeItem(k));
  } catch { /* storage unavailable */ }
}

export const getRefreshToken = () => store.get(REFRESH_KEY);

// ---- An institution admin viewing the app as one of their users ----
const ADMIN_KEYS = { token: "admin_token", user: "admin_user", refresh: "admin_refresh_token" };

/** Park the admin's own session and switch to the token POST /auth/impersonate/:id returned. */
export function startImpersonation(data) {
  if (!store.get(ADMIN_KEYS.token)) {
    store.set(ADMIN_KEYS.token, store.get(TOKEN_KEY) || "");
    store.set(ADMIN_KEYS.user, store.get(USER_KEY) || "");
    store.set(ADMIN_KEYS.refresh, store.get(REFRESH_KEY) || "");
  }
  // The impersonation token has no refresh token; never refresh it with the admin's
  store.remove(REFRESH_KEY);
  saveSession({ access_token: data.access_token, user: data.user });
  try {
    ["impersonatedStudentId", "impersonatedTeacherId", "impersonatedStaffId"].forEach((k) => sessionStorage.removeItem(k));
  } catch { /* storage unavailable */ }
}

/** The admin whose session is parked, or null when nobody is being impersonated. */
export function impersonatingAdmin() {
  if (!store.get(ADMIN_KEYS.token)) return null;
  try { return JSON.parse(store.get(ADMIN_KEYS.user) || "null") || {}; } catch { return {}; }
}

/** Restore the admin's own session. Returns false when there was nothing to restore. */
export function stopImpersonation() {
  const token = store.get(ADMIN_KEYS.token);
  if (!token) return false;
  store.set(TOKEN_KEY, token);
  const user = store.get(ADMIN_KEYS.user);
  if (user) store.set(USER_KEY, user); else store.remove(USER_KEY);
  const refresh = store.get(ADMIN_KEYS.refresh);
  if (refresh) store.set(REFRESH_KEY, refresh); else store.remove(REFRESH_KEY);
  Object.values(ADMIN_KEYS).forEach(store.remove);
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith("edu_ai_")).forEach((k) => sessionStorage.removeItem(k));
  } catch { /* storage unavailable */ }
  return true;
}

export const isImpersonating = () => IMPERSONATION_KEYS.some((k) => store.get(k));

// One refresh at a time: parallel 401s all wait for the same request.
let inFlight = null;

export function refreshAccessToken() {
  if (inFlight) return inFlight;
  const refresh = getRefreshToken();
  if (!refresh) return Promise.reject(new Error("No refresh token"));

  // Plain axios, not axiosClient, so a failing refresh can't trigger itself again
  inFlight = axios.post(`${API_BASE_URL}/auth/refresh`, { refresh })
    .then(({ data }) => {
      saveSession(data);
      return data.access_token;
    })
    .finally(() => { inFlight = null; });
  return inFlight;
}

// Ends this device's session on the server too; never blocks sign-out.
export function revokeSession() {
  const refresh = getRefreshToken();
  if (refresh) axios.post(`${API_BASE_URL}/auth/logout`, { refresh }).catch(() => {});
}
