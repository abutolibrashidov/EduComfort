import { useEffect, useState } from "react";
import axiosClient from "../api/axiosClient";

// Unread message count for the panel bell and menu badge, refreshed every 30 seconds.
export default function useUnreadCount() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const { data } = await axiosClient.get("/messaging/unread-count");
        if (alive) setCount(data?.unread_count || 0);
      } catch {
        // Non-critical: the badge simply stays as it was
      }
    };
    load();
    const timer = setInterval(load, 30000);
    return () => { alive = false; clearInterval(timer); };
  }, []);

  return count;
}
