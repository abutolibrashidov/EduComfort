import React, { useState, useEffect } from 'react';
import { Button, Popconfirm, Table, message } from 'antd';
import { Activity, Bell, Building2, Check, Clock, GraduationCap, RefreshCw, Trash2, TrendingUp, UsersRound, Wallet } from 'lucide-react';
import axiosClient from '../../api/axiosClient';
import { getPlatformStats, getPlatformGrowth } from '../../services/platformService';
import { useTranslation } from 'react-i18next';
import { DashCard, DashColumns, DashEmpty, DashHero, DashSkeleton, StatGrid, useDateFormat } from '../../components/panel/Dash';
import { CountUp } from '../../components/panel/CountUp';

const FEEDBACK_PILL = { bug: 'dash-pill--bad', enhancement: '', general: 'dash-pill--good' };
const NOTICE_PILL = { success: 'dash-pill--good', warning: 'dash-pill--warn', error: 'dash-pill--bad' };

// Monthly counts as labelled bars (one measure per chart, values written out)
const GrowthBars = ({ rows, field }) => {
    const max = Math.max(1, ...rows.map((r) => Number(r[field]) || 0));
    return (
        <ul className="dash-bars">
            {rows.map((r) => (
                <li key={r.month}>
                    <span className="dash-bars__label">{r.month}</span>
                    <span className="dash-bars__track"><span style={{ width: `${((Number(r[field]) || 0) / max) * 100}%` }} /></span>
                    <span className="dash-bars__value"><CountUp value={Number(r[field]) || 0} /></span>
                </li>
            ))}
        </ul>
    );
};

const PlatformDashboard = () => {
    const { t } = useTranslation();
    const fmt = useDateFormat();
    const p = (key, opts) => t(`pub.panel.platform.${key}`, opts);
    const [stats, setStats] = useState({});
    const [growth, setGrowth] = useState([]);
    const [recentInstitutions, setRecentInstitutions] = useState([]);
    const [centers, setCenters] = useState([]);
    const [activeCenters, setActiveCenters] = useState([]);
    const [announcements, setAnnouncements] = useState([]);
    const [feedbacks, setFeedbacks] = useState([]);
    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);

    const fetchAll = async () => {
        setLoading(true);
        const [statsData, growthRes, instRes, annRes, feedRes, notifRes, usageRes] = await Promise.allSettled([
            getPlatformStats(),
            getPlatformGrowth(),
            axiosClient.get('/platform/institutions'),
            axiosClient.get('/announcements'),
            axiosClient.get('/feedbacks'),
            axiosClient.get('/platform/notifications'),
            axiosClient.get('/platform/stats/usage', { params: { days: 7 } }),
        ]);
        if (statsData.status === 'fulfilled' && statsData.value?.stats) setStats(statsData.value.stats);
        if (growthRes.status === 'fulfilled' && growthRes.value?.growth) setGrowth(growthRes.value.growth.slice(-6));
        if (instRes.status === 'fulfilled') {
            const sorted = [...(instRes.value.data || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
            setRecentInstitutions(sorted.slice(0, 6));
            setCenters(sorted.filter((i) => (i.institution_type || 'CENTER') === 'CENTER')
                .sort((a, b) => (b.student_count || 0) - (a.student_count || 0)));
        }
        if (usageRes.status === 'fulfilled') {
            setActiveCenters((usageRes.value.data?.institutions || []).filter((i) => i.institution_type === 'CENTER').slice(0, 5));
        }
        if (annRes.status === 'fulfilled') setAnnouncements(annRes.value.data || []);
        if (feedRes.status === 'fulfilled') setFeedbacks(feedRes.value.data || []);
        if (notifRes.status === 'fulfilled') setNotifications(notifRes.value.data || []);
        setLoading(false);
    };

    useEffect(() => { fetchAll(); }, []);

    const unreadCount = notifications.filter((n) => !n.is_read).length;
    const mostStudents = centers[0];
    const fewestStudents = centers.length > 1 ? centers[centers.length - 1] : null;

    const handleMarkNotifRead = async (id) => {
        try {
            await axiosClient.patch(`/platform/notifications/${id}/read`);
            setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
        } catch { /* silent */ }
    };

    const handleMarkAllRead = async () => {
        try {
            await axiosClient.patch('/platform/notifications/read-all');
            setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
            message.success(t('ui.platformDashboard.barcha_bildirishnomalar_oqildi'));
        } catch { /* silent */ }
    };

    const handleDeleteFeedback = async (id) => {
        try {
            await axiosClient.delete(`/feedbacks/${id}`);
            setFeedbacks((prev) => prev.filter((f) => f.id !== id));
        } catch {
            message.error(t('ui.common.xatolik'));
        }
    };

    if (loading && !stats.total_institutions && !recentInstitutions.length) return <DashSkeleton />;

    return (
        <div>
            <DashHero
                eyebrow={fmt(null, { weekday: 'long', day: 'numeric', month: 'long' })}
                title={p('overview')}
                sub={p('overviewSub')}
                facts={[
                    { label: p('active'), value: `${stats.active_institutions ?? 0} / ${stats.total_institutions ?? 0}` },
                    { label: t('ui.platformDashboard.bildirishnomalar'), value: unreadCount },
                ]}
                actions={<Button icon={<RefreshCw size={16} />} onClick={fetchAll} loading={loading}>{p('refresh')}</Button>}
            />

            <StatGrid items={[
                { label: p('institutions'), value: stats.total_institutions ?? 0, note: `${stats.active_institutions ?? 0} ${p('activeLower')}`, icon: Building2, to: '/platform/centers' },
                { label: p('totalUsers'), value: stats.total_users ?? 0, note: stats.individual_learners > 0 ? `${stats.individual_learners} ${p('individual')}` : undefined, icon: UsersRound, to: '/platform/learners' },
                { label: p('revenueMtd'), value: (Number(stats.revenue_mtd) || 0).toLocaleString('ru-RU'), icon: Wallet, to: '/platform/subscriptions' },
                { label: p('health'), value: `${stats.system_health ?? 0}%`, icon: Activity, to: '/platform/health' },
            ]} />

            <DashColumns
                main={<>
                    <div className="dash-two">
                        <DashCard title={p('growthUsers')}>
                            {growth.length ? <GrowthBars rows={growth} field="users" /> : <DashEmpty icon={TrendingUp} title={p('noGrowth')} />}
                        </DashCard>
                        <DashCard title={p('growthInstitutions')}>
                            {growth.length ? <GrowthBars rows={growth} field="institutions" /> : <DashEmpty icon={TrendingUp} title={p('noGrowth')} />}
                        </DashCard>
                    </div>

                    <div className="dash-two">
                        <DashCard title={p('usage.centersByStudents')} action={{ label: p('split.centers'), to: '/platform/centers' }}>
                            {centers.length ? (
                                <>
                                    <dl className="dash-extremes">
                                        <div>
                                            <dt>{p('usage.mostStudents')}</dt>
                                            <dd><strong>{mostStudents.name}</strong><span><CountUp value={`${mostStudents.student_count || 0} ${p('usage.studentsLower')}`} /></span></dd>
                                        </div>
                                        {fewestStudents && (
                                            <div>
                                                <dt>{p('usage.fewestStudents')}</dt>
                                                <dd><strong>{fewestStudents.name}</strong><span><CountUp value={`${fewestStudents.student_count || 0} ${p('usage.studentsLower')}`} /></span></dd>
                                            </div>
                                        )}
                                    </dl>
                                    <ul className="dash-bars">
                                        {centers.slice(0, 5).map((c) => (
                                            <li key={c.id}>
                                                <span className="dash-bars__label" title={c.name}>{c.name}</span>
                                                <span className="dash-bars__track"><span style={{ width: `${((c.student_count || 0) / Math.max(1, mostStudents.student_count || 0)) * 100}%` }} /></span>
                                                <span className="dash-bars__value"><CountUp value={c.student_count || 0} /></span>
                                            </li>
                                        ))}
                                    </ul>
                                </>
                            ) : <DashEmpty icon={GraduationCap} title={p('noInstitutions')} />}
                        </DashCard>
                        <DashCard title={p('usage.mostActiveWeek')} action={{ label: p('analytics'), to: '/platform/analytics' }}>
                            {activeCenters.length ? (
                                <ul className="dash-bars">
                                    {activeCenters.map((c) => (
                                        <li key={c.id}>
                                            <span className="dash-bars__label" title={`${c.name} · ${p('usage.peakHour')} ${String(c.peak_hour).padStart(2, '0')}:00`}>{c.name}</span>
                                            <span className="dash-bars__track"><span style={{ width: `${(c.requests / Math.max(1, activeCenters[0].requests)) * 100}%` }} /></span>
                                            <span className="dash-bars__value"><CountUp value={c.requests} /></span>
                                        </li>
                                    ))}
                                </ul>
                            ) : <DashEmpty icon={Clock} title={p('usage.noActivity')} />}
                        </DashCard>
                    </div>

                    <DashCard title={p('feedback')} flush>
                        <Table
                            dataSource={feedbacks}
                            rowKey="id"
                            size="small"
                            pagination={{ pageSize: 5, hideOnSinglePage: true }}
                            scroll={{ x: 'max-content' }}
                            locale={{ emptyText: <DashEmpty title={t('ui.common.malumot_yoq')} /> }}
                            columns={[
                                {
                                    title: p('user'), dataIndex: 'user_name', key: 'user_name',
                                    render: (text, r) => <><strong>{text || '—'}</strong><div style={{ fontSize: 12, color: 'var(--pn-muted)' }}>{r.user_role}</div></>,
                                },
                                { title: p('type'), dataIndex: 'type', key: 'type', render: (type) => <span className={`dash-pill ${FEEDBACK_PILL[type] ?? 'dash-pill--muted'}`}>{type}</span> },
                                { title: p('content'), dataIndex: 'content', key: 'content', ellipsis: true },
                                { title: p('date'), dataIndex: 'created_at', key: 'created_at', render: (d) => (d ? fmt(d, { day: 'numeric', month: 'short' }) : '—') },
                                {
                                    key: 'action', width: 56,
                                    render: (_, r) => (
                                        <Popconfirm title={p('deleteFeedback')} onConfirm={() => handleDeleteFeedback(r.id)}>
                                            <Button type="text" danger icon={<Trash2 size={16} />} aria-label={p('deleteFeedback')} />
                                        </Popconfirm>
                                    ),
                                },
                            ]}
                        />
                    </DashCard>
                </>}
                side={<>
                    <DashCard title={p('recentInstitutions')} action={{ label: t('view_all', "Barchasini ko'rish"), to: '/platform/centers' }} flush={recentInstitutions.length > 0}>
                        {recentInstitutions.length > 0 ? (
                            <ul className="dash-list">
                                {recentInstitutions.map((inst) => (
                                    <li key={inst.id} className="dash-row">
                                        <span className="dash-row__icon"><Building2 size={17} aria-hidden="true" /></span>
                                        <div className="dash-row__main">
                                            <strong>{inst.name}</strong>
                                            <span>{inst.user_count ?? 0} {p('usersLower')} · AI ${parseFloat(inst.ai_credits_balance || 0).toFixed(2)}</span>
                                        </div>
                                        <span className={`dash-pill ${inst.is_active ? 'dash-pill--good' : 'dash-pill--bad'}`}>{inst.is_active ? p('active') : p('suspended')}</span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <DashEmpty icon={Building2} title={p('noInstitutions')} />
                        )}
                    </DashCard>

                    <DashCard title={t('ui.platformDashboard.bildirishnomalar')} flush={notifications.length > 0}
                        extra={unreadCount > 0 && <Button size="small" icon={<Check size={14} />} onClick={handleMarkAllRead}>{t('ui.platformDashboard.barchasini_oqildi')}</Button>}>
                        {notifications.length > 0 ? (
                            <ul className="dash-list">
                                {notifications.slice(0, 8).map((n) => (
                                    <li key={n.id} className="dash-row" style={!n.is_read ? { background: '#FFFBF0' } : undefined}>
                                        <span className={`dash-pill ${NOTICE_PILL[n.notification_type] ?? ''}`}>{n.notification_type}</span>
                                        <div className="dash-row__main">
                                            <strong style={{ fontWeight: n.is_read ? 600 : 800 }}>{n.title}</strong>
                                            <span>{n.message}</span>
                                        </div>
                                        {!n.is_read && <Button size="small" type="text" onClick={() => handleMarkNotifRead(n.id)}>{t('ui.platformDashboard.oqildi')}</Button>}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <DashEmpty icon={Bell} title={t('ui.common.malumot_yoq')} />
                        )}
                    </DashCard>

                    {announcements.length > 0 && (
                        <DashCard title={p('announcements')}>
                            <div className="dash-notes" style={{ gridTemplateColumns: '1fr' }}>
                                {announcements.slice(0, 3).map((a) => (
                                    <article key={a.id} className="dash-note">
                                        <time>{a.created_at ? fmt(a.created_at, { day: 'numeric', month: 'short' }) : ''}</time>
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

export default PlatformDashboard;
