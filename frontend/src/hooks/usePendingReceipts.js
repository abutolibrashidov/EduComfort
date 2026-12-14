import { useEffect, useState } from "react";
import axiosClient from "../api/axiosClient";

// Payment receipts from the parents' Telegram bot still waiting for a check (menu badge).
// Refreshed every minute, and at once when the receipts page approves or rejects one.
export default function usePendingReceipts(enabled = true) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    const load = async () => {
      try {
        const { data } = await axiosClient.get("/receipts/pending-count");
        if (alive) setCount(data?.count || 0);
      } catch {
        // Non-critical: the badge simply stays as it was
      }
    };
    const onChange = (e) => setCount(Number(e.detail) || 0);
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener("receipts:changed", onChange);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("receipts:changed", onChange);
    };
  }, [enabled]);

  return count;
}
