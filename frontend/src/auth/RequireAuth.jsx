import React, { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Spin } from "antd";
import axiosClient from "../api/axiosClient";
import { getToken, getCurrentUser, decodeToken } from "../api/auth";
import { clearSession, getRefreshToken, refreshAccessToken, stopImpersonation } from "../api/session";

// Token already confirmed by the server in this page load; checked once, not on every route change
let verifiedToken = null;

const isExpired = (token) => {
  const exp = decodeToken(token)?.exp;
  return !exp || exp * 1000 <= Date.now();
};

/*
 * Signed-in routes. A token in localStorage alone is not enough: an expired token with no
 * refresh token is dropped, and the session is confirmed with GET /auth/me before any panel renders.
 * A page restored from the back/forward cache after sign-out, or a sign-out in another tab,
 * sends the browser to /login.
 */
const RequireAuth = ({ allowedRoles = [] }) => {
  const location = useLocation();
  const token = getToken();
  const stale = !!token && isExpired(token) && !getRefreshToken();
  const [status, setStatus] = useState(token && !stale && verifiedToken === token ? "ok" : "checking");

  useEffect(() => {
    const toLogin = () => { if (!getToken()) window.location.replace("/login"); };
    const onPageShow = (e) => { if (e.persisted) toLogin(); };
    const onStorage = (e) => { if (e.key === "sp_token" || e.key === null) toLogin(); };
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!token || stale || verifiedToken === token) return undefined;
    let cancelled = false;
    // axiosClient skips its refresh-on-401 for /auth/* calls, so renew an expired token first
    (isExpired(token) ? refreshAccessToken() : Promise.resolve())
      .then(() => axiosClient.get("/auth/me"))
      .then(() => { if (!cancelled) { verifiedToken = getToken(); setStatus("ok"); } })
      .catch((err) => {
        if (cancelled) return;
        // No response status = the refresh itself failed or was rejected; 401/403 = server refused the token
        const code = err.response?.status;
        if (code === 401 || code === 403 || (isExpired(token) && !err.response?.data)) {
          clearSession();
          setStatus("denied");
        } else {
          // Network trouble: let the panel open; its own API calls will sign out on 401
          setStatus("ok");
        }
      });
    return () => { cancelled = true; };
  }, [token, stale]);

  if (stale) {
    // An expired "view as" token returns the admin to their own panel
    if (stopImpersonation()) return <Navigate to="/admin/users" replace />;
    clearSession();
  }
  if (!token || stale || status === "denied") {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (status === "checking") {
    return <div style={{ minHeight: "100vh", display: "grid", placeItems: "center" }}><Spin size="large" /></div>;
  }

  const user = getCurrentUser();
  const role = typeof user?.role === "object" ? user.role.value : user?.role;
  if (!user || !role) {
    clearSession();
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // No role restrictions - allow any authenticated user
  if (allowedRoles.length === 0) return <Outlet />;

  // Routes that require the platform owner are strictly enforced
  if (allowedRoles.includes("platform_owner") && allowedRoles.length === 1) {
    if (role === "platform_owner" || user.is_platform_admin === true) return <Outlet />;
    return <Navigate to="/unauthorized" replace />;
  }

  if (allowedRoles.includes(role)) return <Outlet />;

  // Institution super admin may open any non-platform panel
  if (role === "super_admin" && !allowedRoles.includes("platform_owner")) return <Outlet />;

  return <Navigate to="/unauthorized" replace />;
};

export default RequireAuth;
