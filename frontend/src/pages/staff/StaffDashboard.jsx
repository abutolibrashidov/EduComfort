import React, { useState, useEffect } from "react";
import { Button } from "antd";
import { CreditCard, GitBranch, GraduationCap, MessagesSquare, Phone, UserPlus, UsersRound, Wallet } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axiosClient from "../../api/axiosClient";
import { getCurrentUser } from "../../api/auth";
import { DashCard, DashColumns, DashEmpty, DashHero, DashSkeleton, QuickActions, StatGrid, useDateFormat } from "../../components/panel/Dash";
import { formatMonthYear } from "../../utils/format";

const money = (v) => (Number(v) || 0).toLocaleString("ru-RU").replace(/,/g, " ");

const StaffDashboard = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const fmt = useDateFormat();
  const user = getCurrentUser();
  const [dashboardData, setDashboardData] = useState(null);
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [dash, ann] = await Promise.all([
          axiosClient.get("/staff/dashboard"),
          axiosClient.get("/announcements").catch(() => ({ data: [] })),
        ]);
        setDashboardData(dash.data);
        setAnnouncements(Array.isArray(ann.data) ? ann.data : []);
      } catch (error) {
        console.error("Error fetching dashboard:", error);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) return <DashSkeleton />;
  if (!dashboardData) return <DashEmpty title={t("common.error_load", "Ma'lumotlarni yuklashda xatolik")} />;

  const { stats = {}, recent_registrations = [], branch_summary = [] } = dashboardData;
  const som = t("ui.common.som");
  const months = (stats.monthly_stats || []).slice(-6);
  const maxRevenue = Math.max(1, ...months.map((m) => Number(m.revenue) || 0));

  return (
    <div>
      <DashHero
        eyebrow={fmt(null, { weekday: "long", day: "numeric", month: "long" })}
        title={`${t("staff_dashboard", "Xodim paneli")}${user?.first_name ? ` · ${user.first_name}` : ""}`}
        sub={t("staff.subtitle", "Filiallar, foydalanuvchilar va operatsiyalarni boshqarish")}
        facts={[
          { label: t("staff.new_users_today", "Bugun yangi"), value: stats.new_users_today ?? 0 },
          { label: t("staff.total_branches", "Filiallar"), value: stats.total_branches ?? 0 },
        ]}
        actions={<>
          <Button type="primary" icon={<UserPlus size={16} />} onClick={() => navigate("/staff/users")}>{t("staff.add_user", "Foydalanuvchi qo'shish")}</Button>
          <Button icon={<GitBranch size={16} />} onClick={() => navigate("/staff/branches")}>{t("staff.manage_branches", "Filiallarni boshqarish")}</Button>
        </>}
      />

      <StatGrid items={[
        { label: t("branches", "Filiallar"), value: stats.total_branches ?? 0, icon: GitBranch, to: "/staff/branches" },
        { label: t("users", "Foydalanuvchilar"), value: stats.total_users ?? 0, icon: UsersRound, to: "/staff/users" },
        { label: t("total_students", "Faol o'quvchilar"), value: stats.active_students ?? 0, icon: GraduationCap },
        { label: t("total_revenue", "Jami daromad"), value: `${money(stats.total_revenue)}`, note: som, icon: Wallet, to: "/staff/payments" },
      ]} />

      <DashColumns
        main={<>
          <DashCard title={t("staff.recent_registrations", "So'nggi ro'yxatdan o'tganlar")} action={{ label: t("view_all", "Barchasini ko'rish"), to: "/staff/users" }} flush={recent_registrations.length > 0}>
            {recent_registrations.length > 0 ? (
              <ul className="dash-list">
                {recent_registrations.slice(0, 8).map((r) => (
                  <li key={r.id} className="dash-row">
                    <span className="pn-avatar pn-avatar--sm">{(r.first_name || "?").charAt(0).toUpperCase()}</span>
                    <div className="dash-row__main">
                      <strong>{r.first_name} {r.last_name}</strong>
                      <span>{r.phone_number}</span>
                    </div>
                    <span className="dash-pill dash-pill--muted">{t(`roles.${r.role}`, r.role)}</span>
                    <span className={`dash-pill ${r.is_active ? "dash-pill--good" : "dash-pill--warn"}`}>
                      {r.is_active ? t("staff.active", "Faol") : t("staff.pending", "Kutilmoqda")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <DashEmpty icon={UsersRound} title={t("staff.no_registrations", "Yangi ro'yxatlar yo'q")} />
            )}
          </DashCard>

          {months.length > 0 && (
            <DashCard title={t("monthly_revenue_history", "Oylik daromad tarixi")}>
              <ul className="dash-bars">
                {months.map((m, i) => (
                  <li key={`${m.year}-${m.month}-${i}`}>
                    <span className="dash-bars__label">{formatMonthYear(m.month, m.year)}</span>
                    <span className="dash-bars__track"><span style={{ width: `${((Number(m.revenue) || 0) / maxRevenue) * 100}%` }} /></span>
                    <span className="dash-bars__value">{money(m.revenue)} {som}</span>
                  </li>
                ))}
              </ul>
            </DashCard>
          )}
        </>}
        side={<>
          <DashCard title={t("staff.branch_summary", "Filial xulosasi")} action={{ label: t("view_all", "Barchasini ko'rish"), to: "/staff/branches" }} flush={branch_summary.length > 0}>
            {branch_summary.length > 0 ? (
              <ul className="dash-list">
                {branch_summary.map((b) => (
                  <li key={b.id} className="dash-row">
                    <span className="dash-row__icon"><GitBranch size={17} aria-hidden="true" /></span>
                    <div className="dash-row__main">
                      <strong>{b.name}</strong>
                      <span><Phone size={12} style={{ verticalAlign: -1 }} aria-hidden="true" /> {b.phone_number || "—"} · {b.student_count} {t("staff.students", "o'quvchi")}</span>
                    </div>
                    <span className={`dash-pill ${b.is_active ? "dash-pill--good" : "dash-pill--bad"}`}>
                      {b.is_active ? t("staff.active_tag", "Faol") : t("staff.inactive_tag", "Nofaol")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <DashEmpty icon={GitBranch} title={t("staff.no_branches", "Filiallar mavjud emas")} />
            )}
          </DashCard>

          <DashCard title={t("performance_metrics", "Ko'rsatkichlar")}>
            <div className="dash-metrics">
              {[
                { label: t("student_attendance", "Davomat"), value: stats.attendance_rate },
                { label: t("payment_collection", "To'lov yig'imi"), value: stats.collection_rate },
                { label: t("course_completion", "Kurs tugatish"), value: stats.completion_rate },
              ].map((m) => (
                <div key={m.label}>
                  <div className="dash-metrics__top"><span>{m.label}</span><strong>{Number(m.value) || 0}%</strong></div>
                  <div className="dash-bar"><span style={{ width: `${Math.min(100, Number(m.value) || 0)}%` }} /></div>
                </div>
              ))}
            </div>
          </DashCard>

          <DashCard title={t("quick_actions", "Tezkor amallar")}>
            <QuickActions items={[
              { icon: UsersRound, label: t("staff.manage_users", "Foydalanuvchilar"), to: "/staff/users" },
              { icon: GitBranch, label: t("staff.manage_branches", "Filiallar"), to: "/staff/branches" },
              { icon: CreditCard, label: t("ui.common.tolovlar"), to: "/staff/payments" },
              { icon: MessagesSquare, label: t("staff.send_messages", "Xabar yuborish"), to: "/staff/messages" },
            ]} />
          </DashCard>

          {announcements.length > 0 && (
            <DashCard title={t("announcements", "E'lonlar")}>
              <div className="dash-notes" style={{ gridTemplateColumns: "1fr" }}>
                {announcements.slice(0, 3).map((a) => (
                  <article key={a.id} className="dash-note">
                    <time>{fmt(a.created_at, { day: "numeric", month: "short" })}{a.author_name ? ` · ${a.author_name}` : ""}</time>
                    <strong>{a.title}</strong>
                    <p>{a.content}</p>
                  </article>
                ))}
              </div>
            </DashCard>
          )}
        </>}
      />
    </div>
  );
};

export default StaffDashboard;
