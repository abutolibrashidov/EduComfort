import React, { useEffect, useState } from "react";
import { Button } from "antd";
import {
  BookOpen, CalendarDays, CalendarPlus, ClipboardCheck, Clock, FileText, Megaphone, MessagesSquare,
  Sparkles, Trophy, UserRound, UsersRound,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import { useTranslation } from "react-i18next";
import axiosClient from "../../api/axiosClient";
import { getCurrentUser } from "../../api/auth";
import { DashCard, DashColumns, DashEmpty, DashHero, DashSkeleton, QuickActions, StatGrid, useDateFormat } from "../../components/panel/Dash";
import { formatTime } from "../../utils/format";
import { EXAMS_ENABLED } from "../../constants/features";

const greetingKey = () => {
  const hour = new Date().getHours();
  if (hour < 12) return "teacher.greeting_morning";
  if (hour < 18) return "teacher.greeting_afternoon";
  return "teacher.greeting_evening";
};

const TeacherDashboard = () => {
  const [dashboardData, setDashboardData] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const user = getCurrentUser();
  const fmt = useDateFormat();

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const [dashboardRes, announcementsRes] = await Promise.all([
          axiosClient.get("/teacher/dashboard"),
          axiosClient.get("/announcements").catch(() => ({ data: [] })),
        ]);
        setDashboardData(dashboardRes.data);
        setAnnouncements(Array.isArray(announcementsRes.data) ? announcementsRes.data : []);
      } catch (error) {
        console.error("Error fetching dashboard data:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading) return <DashSkeleton />;
  if (!dashboardData) return <DashEmpty title={t("common.error", "Error")} sub={t("ui.common.xatolik")} />;

  const { kpis = {}, todays_lessons = [], progress_snapshot = {}, quick_notes = [] } = dashboardData;
  const firstDate = todays_lessons[0]?.lesson_date;
  const today = dayjs().format("YYYY-MM-DD");
  const scheduleTitle = firstDate && firstDate !== today
    ? (firstDate === dayjs().add(1, "day").format("YYYY-MM-DD") ? t("teacher.tomorrows_schedule", "Ertangi Darslar") : t("teacher.upcoming_schedule", "Kelgusi Darslar"))
    : t("teacher.todays_schedule", "Bugungi Darslar");

  return (
    <div>
      <DashHero
        eyebrow={fmt(null, { weekday: "long", day: "numeric", month: "long" })}
        title={`${t(greetingKey())}, ${user?.first_name || ""}!`}
        sub={EXAMS_ENABLED
          ? t("teacher.welcome_message", { lessons: todays_lessons.length, exams: kpis.upcoming_exams || 0 })
          : t("teacher.welcome_message_lessons", { lessons: todays_lessons.length })}
        facts={[
          { label: t("teacher.current_time"), value: dayjs().format("HH:mm") },
          { label: t("teacher.next_class"), value: (todays_lessons[0]?.time && todays_lessons[0].time !== "TBD" ? formatTime(todays_lessons[0].time) : todays_lessons[0]?.time) || t("teacher.done") },
        ]}
        actions={<>
          <Button type="primary" icon={<Sparkles size={16} />} onClick={() => navigate("/teacher/ai")}>{t("pub.panel.ai.generator")}</Button>
          <Button icon={<CalendarPlus size={16} />} onClick={() => navigate("/teacher/planner")}>{t("teacher.plan_lesson")}</Button>
        </>}
      />

      <StatGrid items={[
        { label: t("teacher.total_students"), value: kpis.total_students ?? 0, note: t("teacher.across_all_groups"), icon: UserRound, to: "/teacher/groups" },
        { label: t("teacher.active_groups"), value: kpis.total_groups ?? 0, note: t("teacher.currently_enrolled"), icon: UsersRound, to: "/teacher/groups" },
        { label: t("teacher.completion_rate"), value: progress_snapshot.average_completion == null ? "—" : `${progress_snapshot.average_completion}%`, note: t("teacher.student_average"), icon: Trophy },
        { label: t("teacher.upcoming_lessons"), value: kpis.upcoming_lessons ?? 0, note: t("teacher.next_7_days"), icon: CalendarDays, to: "/teacher/planner" },
      ]} />

      <DashColumns
        main={<>
          <DashCard title={scheduleTitle} flush
            extra={<span className="dash-pill">{fmt(firstDate || today, { weekday: "short", day: "numeric", month: "short" })}</span>}>
            {todays_lessons.length > 0 ? (
              <ul className="dash-list">
                {todays_lessons.map((lesson, index) => {
                  const isToday = (lesson.lesson_date || today) === today;
                  const isPast = isToday && lesson.time !== "TBD" && dayjs(`${today} ${lesson.time}`).isBefore(dayjs());
                  return (
                    <li key={index} className={`dash-row${isPast ? " is-past" : ""}`}>
                      <span className="dash-row__lead">{lesson.time === "TBD" ? "—" : formatTime(lesson.time)}</span>
                      <div className="dash-row__main">
                        <strong>{lesson.group_name}</strong>
                        <span>{[lesson.subject, lesson.topic].filter(Boolean).join(" · ")}</span>
                      </div>
                      <Button size="small" type={isPast ? "default" : "primary"} onClick={() => navigate("/teacher/groups")}>
                        {isPast ? t("teacher.review") : t("teacher.start")}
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
