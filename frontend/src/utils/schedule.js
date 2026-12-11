/**
 * Lesson times are wall-clock times at the center (Uzbekistan), so the dashboard reads "now" in the
 * same zone as the timetable, whatever time zone the phone or laptop is set to.
 */
export const SCHOOL_TIME_ZONE = 'Asia/Tashkent';

const clockFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: SCHOOL_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** The center's clock at `at`: { date: "2026-12-11", time: "14:26", hour: 14 }. */
export function schoolClock(at = new Date()) {
    const p = Object.fromEntries(clockFormat.formatToParts(at).map(({ type, value }) => [type, value]));
    const hour = p.hour === '24' ? '00' : p.hour;
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${hour}:${p.minute}`, hour: Number(hour) };
}

/** "2026-12-11" plus `days` → "2026-12-12". */
export const addDays = (date, days) =>
    new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** "14:00:00" / "9:05" → "14:00" / "09:05"; "TBD" or empty → null. */
export function hhmm(value) {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? ''));
    return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null;
}

/** Where a lesson stands on the center's clock: "past" (over), "now" (in progress) or "later". */
export function lessonState(lesson, clock) {
    const date = lesson.lesson_date || clock.date;
    if (date !== clock.date) return date < clock.date ? 'past' : 'later';
    const start = hhmm(lesson.time);
    if (!start || clock.time < start) return 'later';
    const end = hhmm(lesson.end_time);
    // Without an end time a lesson counts as over once it has started
    return end && clock.time < end ? 'now' : 'past';
}

/** The first lesson that has not started yet (a lesson that began at 14:00 is not "next" at 14:26), or null. */
export function nextLesson(lessons, clock) {
    return (lessons || [])
        .filter((l) => hhmm(l.time) && lessonState(l, clock) === 'later')
        .map((l) => ({ ...l, lesson_date: l.lesson_date || clock.date }))
        .sort((a, b) => a.lesson_date.localeCompare(b.lesson_date) || hhmm(a.time).localeCompare(hhmm(b.time)))[0] || null;
}
