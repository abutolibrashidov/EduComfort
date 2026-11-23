import { useEffect, useState } from "react";
import axiosClient from "./axiosClient";

// Google sign-in through Google Identity Services' token client, so our own
// styled button can open the Google popup. The backend verifies the token.
const GIS_SRC = "https://accounts.google.com/gsi/client";

let configPromise = null;
let scriptPromise = null;

function loadConfig() {
  if (!configPromise) {
    configPromise = axiosClient
      .get("/auth/google/config")
      .then((res) => res.data)
      .catch(() => ({ enabled: false, client_id: null }));
  }
  return configPromise;
}

function loadScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GIS_SRC;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => { scriptPromise = null; reject(new Error("Google script failed to load")); };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

// Opens the Google popup and resolves with an OAuth access token.
// Rejects with { code: "cancelled" } when the user closes the popup.
async function requestGoogleToken(clientId) {
  await loadScript();
  return new Promise((resolve, reject) => {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "openid email profile",
      callback: (res) => (res.error ? reject({ code: res.error }) : resolve(res.access_token)),
      error_callback: (err) => reject({ code: err?.type === "popup_closed" ? "cancelled" : err?.type || "error" }),
    });
    client.requestAccessToken({ prompt: "select_account" });
  });
}

export function useGoogleSignIn() {
  const [config, setConfig] = useState({ enabled: false, client_id: null });

  useEffect(() => {
    let alive = true;
    loadConfig().then((c) => {
      if (!alive) return;
      setConfig(c);
      if (c.enabled) loadScript().catch(() => {});
    });
    return () => { alive = false; };
  }, []);

  return {
    enabled: !!config.enabled && !!config.client_id,
    getToken: () => requestGoogleToken(config.client_id),
  };
}

// Signs in an existing account. A 404 carries { code: "not_registered", email, first_name, last_name }.
export async function googleLogin(token) {
  const res = await axiosClient.post("/auth/google", { token });
  localStorage.setItem("sp_token", res.data.access_token);
  localStorage.setItem("sp_user", JSON.stringify(res.data.user));
  return res.data;
}
