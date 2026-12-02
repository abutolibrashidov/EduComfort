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
export function saveSession(data) {
  if (!data?.access_token) return;
  store.set(TOKEN_KEY, data.access_token);
  if (data.user) store.set(USER_KEY, JSON.stringify(data.user));
  if (data.refresh_token) store.set(REFRESH_KEY, data.refresh_token);
}

export function clearSession() {
  [TOKEN_KEY, USER_KEY, REFRESH_KEY].forEach(store.remove);
  // AI chats belong to the signed-out user; don't leave them for the next one
  try {
    Object.keys(sessionStorage).filter((k) => k.startsWith("edu_ai_")).forEach((k) => sessionStorage.removeItem(k));
  } catch { /* storage unavailable */ }
}

export const getRefreshToken = () => store.get(REFRESH_KEY);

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
