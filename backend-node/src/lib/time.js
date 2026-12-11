/**
 * Wall-clock date and time where the centers are (Uzbekistan: UTC+5, no daylight saving).
 * Group timetables ("Mon,Wed" + "14:00") and planned lesson dates are local values,
 * so "today" and "now" must be read in the same zone, not in the server's UTC.
 */
export const APP_TIME_ZONE = "Asia/Tashkent";

const DAY_ABBR = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_MS = 86_400_000;

const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Local calendar date "YYYY-MM-DD", `days` after the instant `at`. */
export const localDate = (at = new Date(), days = 0) => dateFormat.format(new Date(at.getTime() + days * DAY_MS));

/** Local time "HH:MM" at the instant `at`. */
export const localTime = (at = new Date()) => timeFormat.format(at);

/** Weekday code of a "YYYY-MM-DD" date, as stored in groups.days_of_week ("Mon"). */
export const weekdayOf = (date) => DAY_ABBR[new Date(`${date}T12:00:00Z`).getUTCDay()];

/** "14:00:00" / "9:05" → "14:00" / "09:05"; anything else ("TBD", null) → null. */
export function hhmm(value) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? ""));
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}
