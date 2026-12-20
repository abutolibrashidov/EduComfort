import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "antd";
import {
  BookOpen, CalendarDays, CalendarPlus, ClipboardCheck, Clock, FileText, Megaphone, MessagesSquare,
  Sparkles, Trophy, UserRound, UsersRound,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axiosClient from "../../api/axiosClient";
import { getCurrentUser } from "../../api/auth";
import { DashCard, DashColumns, DashEmpty, DashHero, DashSkeleton, QuickActions, StatGrid, useDateFormat } from "../../components/panel/Dash";
import { formatTime } from "../../utils/format";
import { addDays, lessonState, nextLesson, schoolClock } from "../../utils/schedule";
import { EXAMS_ENABLED } from "../../constants/features";

// The schedule is re-read this often (and when the tab comes back into view),
// so lessons an admin adds or moves show up without a page reload.
const REFRESH_MS = 5 * 60_000;

const greetingKey = (hour) => {
  if (hour < 12) return "teacher.greeting_morning";
  if (hour < 18) return "teacher.greeting_afternoon";
  return "teacher.greeting_evening";
};

// Current time that updates at every minute change and when the tab is opened again,
// so "Hozirgi vaqt" and "Keyingi dars" move on by themselves.
const useMinuteClock = () => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer;
    const wait = () => {
      timer = setTimeout(() => {
        setNow(new Date());
        wait();
      }, 60_000 - (Date.now() % 60_000) + 50);
    };
    wait();
    const onVisible = () => {
      if (document.visibilityState === "visible") setNow(new Date());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return now;
};

const TeacherDashboard = () => {
  const [dashboardData, setDashboardData] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const lastLoad = useRef(0);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const user = getCurrentUser();
  // A school teacher works with classes (sinflar) in the class journal, not with groups
  const isSchool = user?.institution_type === "SCHOOL";
  const classesPath = isSchool ? "/teacher/sinf-kundaligi" : "/teacher/groups";
  const fmt = useDateFormat();
  const now = useMinuteClock();
  const clock = schoolClock(now);

  const load = useCallback(async ({ silent = false } = {}) => {
    lastLoad.current = Date.now();
    try {
      if (!silent) setLoading(true);
      const [dashboardRes, announcementsRes] = await Promise.all([
        axiosClient.get("/teacher/dashboard"),
        axiosClient.get("/announcements").catch(() => ({ data: [] })),
      ]);
      setDashboardData(dashboardRes.data);
      setAnnouncements(Array.isArray(announcementsRes.data) ? announcementsRes.data : []);
    } catch (error) {
      console.error("Error fetching dashboard data:", error);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const refresh = () => {
      if (document.visibilityState === "visible" && Date.now() - lastLoad.current > 60_000) load({ silent: true });
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  if (loading) return <DashSkeleton />;
  if (!dashboardData) return <DashEmpty title={t("common.error", "Error")} sub={t("ui.common.xatolik")} />;

  const { kpis = {}, todays_lessons = [], next_lessons, progress_snapshot = {}, quick_notes = [] } = dashboardData;
  const today = clock.date;
  const tomorrow = addDays(today, 1);
  const firstDate = todays_lessons[0]?.lesson_date;
  const lessonsToday = todays_lessons.filter((l) => (l.lesson_date || today) === today).length;
  const scheduleTitle = firstDate && firstDate !== today
    ? (firstDate === tomorrow ? t("teacher.tomorrows_schedule", "Ertangi Darslar") : t("teacher.upcoming_schedule", "Kelgusi Darslar"))
    : t("teacher.todays_schedule", "Bugungi Darslar");

  // A lesson that has started and not ended yet: "Dars bo'lyapti" under the clock
  const current = todays_lessons.find((l) => lessonState(l, clock) === "now");
  // Next lesson = the first one that has not started yet (at 14:26 a 14:00 lesson is no longer "next"),
  // always with its day: BUGUN, ERTAGA or the weekday.
  // An older API without next_lessons still gives the right answer for today from today's list.
  const next = nextLesson(next_lessons ?? todays_lessons, clock);
  const nextDay = !next
    ? null
    : next.lesson_date === today
      ? t("ui.common.bugun")
      : next.lesson_date === tomorrow
        ? t("ui.common.ertaga")
        : fmt(`${next.lesson_date}T12:00:00`, { weekday: "long", day: "numeric", month: "short" });

  const exams = kpis.upcoming_exams || 0;
  const welcome = lessonsToday === 0 && !(EXAMS_ENABLED && exams)
    ? t("teacher.no_lessons_today")
    : EXAMS_ENABLED
      ? t("teacher.welcome_message", { lessons: lessonsToday, exams })
      : t("teacher.welcome_message_lessons", { lessons: lessonsToday });

  return (
    <div>
      <DashHero
        eyebrow={fmt(`${today}T12:00:00`, { weekday: "long", day: "numeric", month: "long" })}
        title={`${t(greetingKey(clock.hour))}, ${user?.first_name || ""}!`}
        sub={welcome}
        facts={[
          { label: t("teacher.current_time"), value: clock.time, note: current ? t("teacher.lesson_in_progress") : null, noteTone: "live" },
          { label: t("teacher.next_class"), value: next ? formatTime(next.time) : "—", note: nextDay },
        ]}
        actions={<>
          <Button type="primary" icon={<Sparkles size={16} />} onClick={() => navigate("/teacher/ai")}>{t("pub.panel.ai.generator")}</Button>
          <Button icon={<CalendarPlus size={16} />} onClick={() => navigate("/teacher/planner")}>{t("teacher.plan_lesson")}</Button>
        </>}
      />

      <StatGrid items={[
        { label: t("teacher.total_students"), value: kpis.total_students ?? 0, note: isSchool ? t("teacher.across_all_classes", "Barcha sinflar bo'yicha") : t("teacher.across_all_groups"), icon: UserRound, to: classesPath },
        { label: isSchool ? t("teacher.active_classes", "Sinflar") : t("teacher.active_groups"), value: kpis.total_groups ?? 0, note: t("teacher.currently_enrolled"), icon: UsersRound, to: classesPath },
        { label: t("teacher.completion_rate"), value: progress_snapshot.average_completion == null ? "—" : `${progress_snapshot.average_completion}%`, note: t("teacher.student_average"), icon: Trophy },
        { label: t("teacher.upcoming_lessons"), value: kpis.upcoming_lessons ?? 0, note: t("teacher.next_7_days"), icon: CalendarDays, to: "/teacher/planner" },
      ]} />

      <DashColumns
        main={<>
          <DashCard title={scheduleTitle} flush
            extra={<span className="dash-pill">{fmt(`${firstDate || today}T12:00:00`, { weekday: "short", day: "numeric", month: "short" })}</span>}>
            {todays_lessons.length > 0 ? (
              <ul className="dash-list">
                {todays_lessons.map((lesson, index) => {
                  // A lesson still in progress is not over yet; one without an end time is over once it starts
                  const state = lessonState(lesson, clock);
                  const isPast = state === "past";
                  const isNow = state === "now";
                  return (
                    <li key={index} className={`dash-row${isPast ? " is-past" : ""}`}>
                      <span className="dash-row__lead">{lesson.time === "TBD" ? "—" : formatTime(lesson.time)}</span>
                      <div className="dash-row__main">
                        <strong>{lesson.group_name}</strong>
                        <span>{[lesson.subject, lesson.topic].filter(Boolean).join(" · ")}</span>
                      </div>
                      {isNow && <span className="dash-pill dash-pill--good">{t("teacher.now")}</span>}
                      {/* During the lesson the useful step is taking attendance */}
                      <Button size="small" type={isPast ? "default" : "primary"} onClick={() => navigate(isSchool ? "/teacher/sinf-kundaligi" : isNow ? "/teacher/attendance" : "/teacher/groups")}>
                        {isPast ? t("teacher.review") : isNow ? t("teacher.attendance") : t("teacher.start")}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <DashEmpty icon={Clock} title={t("teacher.no_lessons_today", "Yaqin kunlarda darslar yo'q")}
                action={<Button type="primary" onClick={() => navigate("/teacher/planner")}>{t("teacher.plan_lesson")}</Button>} />
            )}
          </DashCard>

          {announcements.length > 0 && (
            <DashCard title={t("teacher.announcements")} action={{ label: t("teacher.view_all"), to: "/teacher/announcements" }}>
              <div className="dash-notes">
                {announcements.slice(0, 3).map((a) => (
                  <article key={a.id} className="dash-note">
                    <time>{fmt(a.created_at, { day: "numeric", month: "short" })}</time>
                    <strong>{a.title}</strong>
                    <p>{a.content}</p>
                  </article>
                ))}
              </div>
            </DashCard>
          )}
        </>}
        side={<>
          <DashCard title={t("teacher.quick_actions")}>
            <QuickActions items={[
              { icon: Sparkles, label: t("pub.panel.ai.generator"), to: "/teacher/ai" },
              { icon: CalendarPlus, label: t("teacher.plan_lesson"), to: "/teacher/planner" },
              { icon: ClipboardCheck, label: t("teacher.attendance"), to: "/teacher/attendance" },
              ...(EXAMS_ENABLED ? [{ icon: FileText, label: t("teacher.exams"), to: "/teacher/exams" }] : []),
              { icon: BookOpen, label: t("teacher.materials"), to: "/teacher/materials" },
              { icon: Megaphone, label: t("teacher.announce"), to: "/teacher/announcements" },
              { icon: MessagesSquare, label: t("teacher.messages"), to: "/teacher/chat" },
            ]} />
          </DashCard>

          <DashCard title={t("teacher.reminders")} flush={quick_notes.length > 0}>
            {quick_notes.length > 0 ? (
              <ul className="dash-list">
                {quick_notes.map((note, i) => (
                  <li key={i} className="dash-row"><div className="dash-row__main"><strong style={{ whiteSpace: "normal" }}>{note}</strong></div></li>
                ))}
              </ul>
            ) : (
              <DashEmpty title={t("teacher.no_reminders")} />
            )}
          </DashCard>
        </>}
      />
    </div>
  );
};

export default TeacherDashboard;
