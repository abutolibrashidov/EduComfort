/**
 * How much each institution uses the platform, by hour.
 * Every authenticated request from an institution's user is counted in memory and
 * written once a minute as one row per (institution, user, UTC hour), so the owner
 * console can show requests and active users per institution and per hour of the day.
 */
import { db } from "../db/index.js";
import { logger } from "../lib/logger.js";

const FLUSH_MS = 60_000;
const TASHKENT_OFFSET_H = 5; // UTC+5, no daylight saving

/** "2026-12-21T09" — the UTC hour an instant falls in. */
const utcHour = (at) => at.toISOString().slice(0, 13);

let pending = new Map();
let timer = null;

export function recordActivity(user) {
  if (!user?.institution_id) return;
  const key = `${user.institution_id}|${user.id}|${utcHour(new Date())}`;
  pending.set(key, (pending.get(key) || 0) + 1);
  if (!timer) {
    timer = setInterval(() => flushActivity().catch((err) => logger.warn(`Usage flush failed: ${err.message}`)), FLUSH_MS);
    timer.unref?.();
  }
}

export async function flushActivity() {
  if (!pending.size) return;
  const batch = pending;
  pending = new Map();
  const rows = [...batch].map(([key, requests]) => {
    const [institution_id, user_id, hour_utc] = key.split("|");
    return { institution_id: Number(institution_id), user_id: Number(user_id), hour_utc, requests };
  });
  for (let i = 0; i < rows.length; i += 200) {
    await db("institution_activity")
      .insert(rows.slice(i, i + 200))
      .onConflict(["institution_id", "user_id", "hour_utc"])
      .merge({ requests: db.raw("institution_activity.requests + excluded.requests") });
  }
}

/**
 * Usage over the last `days` days: totals per Tashkent hour of day (0-23) and, per
 * institution, requests, distinct active users, the busiest hour and its 24-hour profile.
 */
export async function usageStats(days) {
  await flushActivity().catch(() => {});
  const since = utcHour(new Date(Date.now() - days * 86_400_000));
  const rows = await db("institution_activity")
    .where("hour_utc", ">=", since)
    .select("institution_id", "user_id", "hour_utc", "requests");

  const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, requests: 0, users: new Set() }));
  const perInst = new Map();
  for (const r of rows) {
    const hour = (Number(r.hour_utc.slice(11, 13)) + TASHKENT_OFFSET_H) % 24;
    const requests = Number(r.requests) || 0;
    byHour[hour].requests += requests;
    byHour[hour].users.add(r.user_id);
    if (!perInst.has(r.institution_id)) {
      perInst.set(r.institution_id, { requests: 0, users: new Set(), hours: Array(24).fill(0) });
    }
    const inst = perInst.get(r.institution_id);
    inst.requests += requests;
    inst.users.add(r.user_id);
    inst.hours[hour] += requests;
  }

  const ids = [...perInst.keys()];
  const meta = ids.length
    ? await db("institutions").whereIn("id", ids).whereNot("subdomain", "like", "%__deleted_%").select("id", "name", "institution_type")
    : [];
  const metaBy = new Map(meta.map((m) => [m.id, m]));

  const institutions = ids
    .filter((id) => metaBy.has(id))
    .map((id) => {
      const s = perInst.get(id);
      const peak = s.hours.indexOf(Math.max(...s.hours));
      return {
        id,
        name: metaBy.get(id).name,
        institution_type: metaBy.get(id).institution_type || "CENTER",
        requests: s.requests,
        active_users: s.users.size,
        peak_hour: peak,
        hours: s.hours,
      };
    })
    .sort((a, b) => b.requests - a.requests);

  return {
    days,
    by_hour: byHour.map((h) => ({ hour: h.hour, requests: h.requests, users: h.users.size })),
    institutions,
  };
}
