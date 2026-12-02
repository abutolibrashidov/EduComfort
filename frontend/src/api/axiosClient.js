import axios from "axios";
import { API_BASE_URL } from "./config";
import { clearSession, getRefreshToken, isImpersonating, refreshAccessToken, stopImpersonation } from "./session";

// ✅ FIX 1: Removed the fragile `getBaseUrl()` function that checked window.location at runtime.
//    The correct URL is now always set at BUILD TIME via the VITE_API_URL env variable.
//    .env.development  → VITE_API_URL=http://localhost:8000
//    .env.production   → VITE_API_URL=https://api.educomfort.uz
//    Vite guarantees the right value is baked in at build time — no runtime guessing needed.

export const INSTITUTION_BLOCKED_EVENT = "educomfort:institution-blocked";

const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: {
    "Content-Type": "application/json",
  },
});

// ========================= Request Interceptor =========================
axiosClient.interceptors.request.use(
  (config) => {
    // ✅ FIX 2: Removed console.log on every request — was leaking full URLs
    //    and Authorization tokens in the production browser console.
    //    Only log in development.
    if (import.meta.env.DEV) {
      console.log(`🚀 ${config.method?.toUpperCase()} ${config.url}`);
    }

    const token = localStorage.getItem("sp_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Legacy "view as" by id (kept for old sessions; new impersonation uses the target's own token)
    const impStudentId = sessionStorage.getItem("impersonatedStudentId");
    const impTeacherId = sessionStorage.getItem("impersonatedTeacherId");

    if (config.url) {
      if (impTeacherId && (config.url.startsWith('/teacher') || config.url.includes('/teacher/'))) {
        config.params = { ...config.params, teacher_id: impTeacherId };
      } else if (impStudentId && (config.url.startsWith('/student') || config.url.includes('/student/'))) {
        config.params = { ...config.params, student_id: impStudentId };
      }
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// ========================= Response Interceptor =========================
axiosClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error.response?.status;
    const original = error.config;

    // No response at all (server restarting, connection dropped): try once more after a short pause.
    // Safe for POSTs too: the server rejects duplicates (e.g. "Student already in this group").
    if (!error.response && error.code === "ERR_NETWORK" && original && !original._networkRetried) {
      original._networkRetried = true;
      await new Promise((resolve) => setTimeout(resolve, 800));
      return axiosClient(original);
    }

    // Expired access token: get a new one with the refresh token and replay the request once.
    // Skipped for /auth/* calls and while impersonating (the stored refresh token is the admin's).
    if (status === 401 && original && !original._retried && !original.url?.startsWith("/auth/")
        && getRefreshToken() && !isImpersonating()) {
      original._retried = true;
      try {
        const token = await refreshAccessToken();
        original.headers = { ...original.headers, Authorization: `Bearer ${token}` };
        return axiosClient(original);
      } catch {
        // Refresh failed too: fall through to the sign-out below
      }
    }

    // ✅ FIX 3: Removed the 307/308 redirect handler.
    //    Since main.py sets `redirect_slashes=False`, these redirects should
    //    NEVER happen. Keeping a retry handler here could mask bugs and
    //    cause hard-to-debug infinite loops. Removed entirely.
    //    If you see 307s, the fix is in the backend route definition, not here.

    // ✅ FIX 4: 401 handler — only clear session and redirect if NOT on login page
    if (status === 401) {
      const currentPath = window.location.pathname;
      if (!currentPath.includes("/login")) {
        // A "view as" token expired: hand the admin back their own session instead of signing them out
        if (stopImpersonation()) {
          window.location.href = "/admin/users";
          return Promise.reject(error);
        }
        clearSession();
        // Small delay to let any in-flight requests settle
        setTimeout(() => {
          window.location.href = "/login";
        }, 100);
      }
    }

    // Institution blocked for non-payment: <InstitutionBlocked /> covers the app until it's paid
    if (status === 402 && error.response?.data?.detail?.code === "institution_blocked") {
      window.dispatchEvent(new CustomEvent(INSTITUTION_BLOCKED_EVENT, { detail: error.response.data.detail }));
    }

    // ✅ FIX 5: Log errors only in development — don't expose internal errors in production console
    if (import.meta.env.DEV) {
      if (axios.isCancel(error)) {
        // Silently ignore canceled requests during navigation
        return Promise.reject(error);
      }

      console.error(
        `❌ API Error: ${error.config?.method?.toUpperCase()} ${error.config?.url}`,
        `Status: ${status}`,
        error.response?.data
      );
    }

    return Promise.reject(error);
  }
);

export default axiosClient;
