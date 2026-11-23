import { useEffect, useState } from "react";
import axiosClient from "./axiosClient";

// Sign-in through the EduComfort Telegram bot: the bot asks for the user's own
// contact and matches the phone number to an account; the page polls for the result.
const POLL_MS = 2000;

let configPromise = null;

export function useTelegramSignIn() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!configPromise) {
      configPromise = axiosClient
        .get("/auth/telegram/config")
        .then((res) => !!res.data?.enabled)
        .catch(() => false);
    }
    configPromise.then((v) => alive && setEnabled(v));
    return () => { alive = false; };
  }, []);

  return enabled;
}

// Returns { nonce, code, url, expires_in }
export async function startTelegramLogin() {
  const res = await axiosClient.post("/auth/telegram/start");
  return res.data;
}

// Polls until the bot confirms. Resolves with the token payload, rejects with
// { code: "not_registered" | "expired" | "cancelled" } or an axios error.
export function waitForTelegramLogin(nonce, signal) {
  return new Promise((resolve, reject) => {
    let timer;
    const stop = () => { clearTimeout(timer); reject({ code: "cancelled" }); };
    signal?.addEventListener("abort", stop, { once: true });

    const tick = async () => {
      try {
        const { data } = await axiosClient.get(`/auth/telegram/status/${nonce}`);
        if (signal?.aborted) return;
        if (data.status === "pending") { timer = setTimeout(tick, POLL_MS); return; }
        signal?.removeEventListener("abort", stop);
        if (data.status !== "ok") return reject({ code: data.status });
        localStorage.setItem("sp_token", data.access_token);
        localStorage.setItem("sp_user", JSON.stringify(data.user));
        resolve(data);
      } catch (err) {
        if (signal?.aborted) return;
        // Brief network hiccups shouldn't end the attempt
        if (!err?.response) { timer = setTimeout(tick, POLL_MS * 2); return; }
        signal?.removeEventListener("abort", stop);
        reject(err);
      }
    };
    timer = setTimeout(tick, POLL_MS);
  });
}
