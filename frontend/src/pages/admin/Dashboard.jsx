import React, { useState, useEffect } from 'react';
import { Button } from 'antd';
import {
  Briefcase, CreditCard, GraduationCap, MessagesSquare, PiggyBank, UserPlus, UsersRound, Wallet, Building2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axiosClient from '../../api/axiosClient';
import { getCurrentUser } from '../../api/auth';
import { useBranding } from '../../contexts/BrandingContext';
import { DashCard, DashColumns, DashEmpty, DashHero, DashSkeleton, QuickActions, StatGrid, useDateFormat } from '../../components/panel/Dash';
import { CountUp } from '../../components/panel/CountUp';
import { formatMonthYear } from "../../utils/format";

const ROLE_PILL = { student: '', teacher: 'dash-pill--good', super_admin: 'dash-pill--warn' };

const money = (v) => (Number(v) || 0).toLocaleString('ru-RU').replace(/,/g, ' ');

export default function Dashboard() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const fmt = useDateFormat();
  const user = getCurrentUser();
  const { branding } = useBranding() || {};
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [recentUsers, setRecentUsers] = useState([]);
  const [announcements, setAnnouncements] = useState([]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [dash, ann] = await Promise.all([
          axiosClient.get('/admin/dashboard-stats'),
          axiosClient.get('/announcements').catch(() => ({ data: [] })),
        ]);
        setStats(dash.data.metrics || {});
        setRecentUsers(dash.data.recent_users || []);
        setAnnouncements(Array.isArray(ann.data) ? ann.data : []);
      } catch (e) {
        console.error(e);
        setStats({});
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  if (loading) return <DashSkeleton />;

  const isSchool = branding?.institution_type === 'SCHOOL';
  const som = t('ui.common.som');
  const roleName = (role) => ({
    student: t('roles.student', "O'quvchi"),
    teacher: t('roles.teacher', "O'qituvchi"),
    admin: t('roles.admin', 'Admin'),
    super_admin: t('roles.super_admin', 'Super Admin'),
    staff: t('roles.staff', 'Xodim'),
  }[role] || role);

  const months = (stats.monthly_stats || []).slice(-6);
  const maxRevenue = Math.max(1, ...months.map((m) => Number(m.revenue) || 0));

  return (
    <div>
      <DashHero
        eyebrow={fmt(null, { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`${t('dashboard', 'Boshqaruv Paneli')}${branding?.name ? ` · ${branding.name}` : ''}`}
        sub={t('dashboard_welcome', 'Bugungi holat va statistika')}
        facts={[
          { label: t('total_revenue', 'Daromad'), value: `${money(stats.total_revenue)}` },
          { label: t('net_profit', 'Sof foyda'), value: `${money(stats.net_profit)}` },
        ]}
        actions={<>
          <Button type="primary" icon={<UserPlus size={16} />} onClick={() => navigate('/admin/students')}>{t('add_student', "O'quvchi qo'shish")}</Button>
          <Button icon={<CreditCard size={16} />} onClick={() => navigate('/admin/payments')}>{t('view_payments', "To'lovlar")}</Button>
        </>}
      />

      <StatGrid columns={4} items={[
        { label: t('total_students', "Jami o'quvchilar"), value: stats.total_students ?? 0, note: t('active_learners', "Faol o'quvchilar"), icon: GraduationCap, to: '/admin/students' },
        { label: t('total_teachers', "Jami o'qituvchilar"), value: stats.total_teachers ?? 0, note: t('verified_educators', "Tasdiqlangan o'qituvchilar"), icon: UsersRound, to: '/admin/teachers' },
        { label: isSchool ? t('ui.common.sinflar') : t('groups', 'Guruhlar'), value: stats.total_groups ?? 0, icon: Building2, to: isSchool ? '/admin/sinflar' : '/admin/groups' },
        { label: t('staff_and_admins', 'Xodim va adminlar'), value: stats.total_staff ?? 0, note: t('management_team', 'Boshqaruv jamoasi'), icon: Briefcase },
      ]} />

      <DashColumns
        main={<>
          <DashCard title={t('monthly_revenue_history', 'Oylik daromad tarixi')} action={{ label: t('finance.title', 'Moliya'), to: '/admin/finance' }}>
            {months.length > 0 ? (
              <ul className="dash-bars" aria-label={t('monthly_revenue_history', 'Oylik daromad tarixi')}>
                {months.map((m, i) => (
                  <li key={`${m.year}-${m.month}-${i}`}>
                    <span className="dash-bars__label">{formatMonthYear(m.month, m.year)}</span>
                    <span className="dash-bars__track"><span style={{ width: `${((Number(m.revenue) || 0) / maxRevenue) * 100}%` }} /></span>
                    <span className="dash-bars__value"><CountUp value={`${money(m.revenue)} ${som}`} /></span>
                  </li>
                ))}
              </ul>
            ) : (
              <DashEmpty icon={PiggyBank} title={t('ui.common.malumot_yoq', "Hozircha ma'lumot yo'q")} />
            )}
          </DashCard>

          <DashCard title={t('recent_users', "So'nggi foydalanuvchilar")} action={{ label: t('view_all', "Barchasini ko'rish"), to: '/admin/users' }} flush={recentUsers.length > 0}>
            {recentUsers.length > 0 ? (
              <ul className="dash-list">
                {recentUsers.slice(0, 8).map((u) => (
                  <li key={u.id} className="dash-row">
                    <span className="pn-avatar pn-avatar--sm">{u.name?.charAt(0)?.toUpperCase()}</span>
                    <div className="dash-row__main">
                      <strong>{u.name}</strong>
                      <span>{u.email || u.phone_number || ''}</span>
                    </div>
                    <span className={`dash-pill ${ROLE_PILL[u.role] ?? 'dash-pill--muted'}`}>{roleName(u.role)}</span>
                    <span className="dash-row__end">{fmt(u.created_at, { day: 'numeric', month: 'short' })}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <DashEmpty icon={UsersRound} title={t('ui.common.malumot_yoq', "Hozircha ma'lumot yo'q")} />
            )}
          </DashCard>
        </>}
        side={<>
          <DashCard title={t('performance_metrics', "Ko'rsatkichlar")}>
            <div className="dash-metrics">
              {[
                { label: t('student_attendance', 'Davomat'), value: stats.attendance_rate },
                { label: t('payment_collection', "To'lov yig'imi"), value: stats.collection_rate },
                { label: t('course_completion', 'Kurs tugatish'), value: stats.completion_rate },
              ].map((m) => (
                <div key={m.label}>
                  <div className="dash-metrics__top"><span>{m.label}</span><strong><CountUp value={`${Number(m.value) || 0}%`} /></strong></div>
                  <div className="dash-bar"><span style={{ width: `${Math.min(100, Number(m.value) || 0)}%` }} /></div>
                </div>
              ))}
            </div>
          </DashCard>

          <DashCard title={t('quick_actions', 'Tezkor amallar')}>
            <QuickActions items={[
              { icon: UserPlus, label: t('add_student', "O'quvchi qo'shish"), to: '/admin/students' },
              { icon: Building2, label: isSchool ? t('create_class', 'Sinf yaratish') : t('create_group', 'Guruh yaratish'), to: isSchool ? '/admin/sinflar' : '/admin/groups' },
              { icon: CreditCard, label: t('view_payments', "To'lovlar"), to: '/admin/payments' },
              { icon: Wallet, label: t('finance.title', 'Moliya'), to: '/admin/finance' },
              { icon: MessagesSquare, label: t('messages', 'Xabarlar'), to: '/admin/messages' },
            ]} />
          </DashCard>

          {announcements.length > 0 && (
            <DashCard title={t('announcements', "E'lonlar")} action={{ label: t('view_all', "Barchasini ko'rish"), to: '/admin/announcements' }}>
              <div className="dash-notes" style={{ gridTemplateColumns: '1fr' }}>
                {announcements.slice(0, 3).map((a) => (
                  <article key={a.id} className="dash-note">
                    <time>{fmt(a.created_at, { day: 'numeric', month: 'short' })}{a.author_name ? ` · ${a.author_name}` : ''}</time>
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
}
