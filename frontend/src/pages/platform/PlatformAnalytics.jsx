import React, { useState, useEffect } from 'react';
import { Button, Segmented, Table, Tooltip } from 'antd';
import { Activity, Clock, RefreshCw, Trophy, UsersRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../../api/axiosClient';
import { DashCard, DashEmpty, DashHero, DashSkeleton, StatGrid } from '../../components/panel/Dash';
import { CountUp } from '../../components/panel/CountUp';

const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;
const hourRange = (h) => `${hourLabel(h)}–${hourLabel((h + 1) % 24)}`;
const typeOf = (inst) => inst.institution_type || 'CENTER';

// Requests per hour of the day (Tashkent time), one bar per hour
const HourBars = ({ hours, unit }) => {
    const max = Math.max(1, ...hours);
    return (
        <div className="dash-hours" role="list">
            {hours.map((v, h) => (
                <Tooltip key={h} title={`${hourRange(h)} · ${v.toLocaleString('ru-RU')} ${unit}`}>
                    <div className="dash-hours__col" role="listitem" aria-label={`${hourRange(h)}: ${v}`}>
                        <span className="dash-hours__bar" style={{ height: `${(v / max) * 100}%` }} />
                        <span className="dash-hours__label">{h % 3 === 0 ? String(h).padStart(2, '0') : ''}</span>
                    </div>
                </Tooltip>
            ))}
        </div>
    );
};

// Compact 24-cell strip: darker cell = busier hour
const HeatStrip = ({ hours, unit }) => {
    const max = Math.max(1, ...hours);
    return (
        <div className="dash-heat">
            {hours.map((v, h) => (
                <Tooltip key={h} title={`${hourRange(h)} · ${v} ${unit}`}>
                    <span style={{ opacity: v ? 0.15 + (v / max) * 0.85 : 0.06 }} />
                </Tooltip>
            ))}
        </div>
    );
};

const PlatformAnalytics = () => {
    const { t } = useTranslation();
    const p = (key, opts) => t(`pub.panel.platform.${key}`, opts);
    const u = (key, opts) => p(`usage.${key}`, opts);
    const [days, setDays] = useState(7);
    const [kind, setKind] = useState('CENTER');
    const [usage, setUsage] = useState(null);
    const [institutions, setInstitutions] = useState([]);
    const [loading, setLoading] = useState(true);

    const fetchData = async () => {
        setLoading(true);
        const [usageRes, instRes] = await Promise.allSettled([
            api.get('/platform/stats/usage', { params: { days } }),
            api.get('/platform/institutions'),
        ]);
        if (usageRes.status === 'fulfilled') setUsage(usageRes.value.data);
        if (instRes.status === 'fulfilled') setInstitutions(instRes.value.data || []);
        setLoading(false);
    };

    useEffect(() => { fetchData(); }, [days]);

    if (loading && !usage) return <DashSkeleton />;

    const inKind = (i) => kind === 'ALL' || typeOf(i) === kind;
    const active = (usage?.institutions || []).filter(inKind);
    const hours = Array(24).fill(0);
    for (const inst of active) inst.hours.forEach((v, h) => { hours[h] += v; });
    const totalRequests = hours.reduce((a, b) => a + b, 0);
    const activeUsers = active.reduce((a, i) => a + i.active_users, 0);
    const peakHour = totalRequests ? hours.indexOf(Math.max(...hours)) : null;
    const top = active[0];

    const byStudents = institutions.filter(inKind).sort((a, b) => (b.student_count || 0) - (a.student_count || 0));
    const most = byStudents[0];
    const least = byStudents.length > 1 ? byStudents[byStudents.length - 1] : null;
    const unit = u('requestsLower');

    return (
        <div>
            <DashHero
                eyebrow={p('analytics')}
                title={u('title')}
                sub={u('sub')}
                facts={[
                    { label: u('mostStudents'), value: most ? most.name : '—', note: most ? `${most.student_count || 0} ${u('studentsLower')}` : undefined },
                    { label: u('fewestStudents'), value: least ? least.name : '—', note: least ? `${least.student_count || 0} ${u('studentsLower')}` : undefined },
                ]}
                actions={<Button icon={<RefreshCw size={16} />} onClick={fetchData} loading={loading}>{p('refresh')}</Button>}
            />

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                <Segmented
                    value={kind}
                    onChange={setKind}
                    options={[
                        { value: 'CENTER', label: p('split.centers') },
                        { value: 'SCHOOL', label: p('split.schools') },
                        { value: 'ALL', label: p('split.all') },
                    ]}
                />
                <Segmented
                    value={days}
                    onChange={setDays}
                    options={[
                        { value: 1, label: u('today') },
                        { value: 7, label: u('days', { count: 7 }) },
                        { value: 30, label: u('days', { count: 30 }) },
                    ]}
                />
            </div>

            <StatGrid columns={4} items={[
                { label: u('requests'), value: totalRequests, icon: Activity },
                { label: u('activeUsers'), value: activeUsers, icon: UsersRound },
                { label: u('mostActive'), value: top ? top.name : '—', note: top ? `${top.requests.toLocaleString('ru-RU')} ${unit}` : undefined, icon: Trophy },
                { label: u('peakHour'), value: peakHour == null ? '—' : hourRange(peakHour), icon: Clock },
            ]} />

            <DashCard title={u('byHour')}>
                {totalRequests ? <HourBars hours={hours} unit={unit} /> : <DashEmpty icon={Clock} title={u('noActivity')} sub={u('noActivitySub')} />}
            </DashCard>

            <DashCard title={u('ranking')} flush>
                <Table
                    dataSource={active}
                    rowKey="id"
                    size="small"
                    pagination={{ pageSize: 10, hideOnSinglePage: true }}
                    scroll={{ x: 'max-content' }}
                    locale={{ emptyText: <DashEmpty title={u('noActivity')} /> }}
                    columns={[
                        { title: '#', key: 'rank', width: 44, render: (_, __, i) => i + 1 },
                        { title: u('institution'), dataIndex: 'name', key: 'name', render: (v) => <strong>{v}</strong> },
                        { title: u('requests'), dataIndex: 'requests', key: 'requests', sorter: (a, b) => a.requests - b.requests, render: (v) => <CountUp value={v} /> },
                        { title: u('activeUsers'), dataIndex: 'active_users', key: 'active_users', sorter: (a, b) => a.active_users - b.active_users },
                        { title: u('peakHour'), dataIndex: 'peak_hour', key: 'peak_hour', render: (h) => hourRange(h) },
                        { title: u('dayProfile'), key: 'hours', width: 200, render: (_, r) => <HeatStrip hours={r.hours} unit={unit} /> },
                    ]}
                />
            </DashCard>

            <DashCard title={u('studentsRanking')} flush>
                <Table
                    dataSource={byStudents}
                    rowKey="id"
                    size="small"
                    pagination={{ pageSize: 10, hideOnSinglePage: true }}
                    scroll={{ x: 'max-content' }}
                    locale={{ emptyText: <DashEmpty title={p('noInstitutions')} /> }}
                    columns={[
                        { title: '#', key: 'rank', width: 44, render: (_, __, i) => i + 1 },
                        { title: u('institution'), dataIndex: 'name', key: 'name', render: (v) => <strong>{v}</strong> },
                        { title: p('split.students'), dataIndex: 'student_count', key: 'student_count', sorter: (a, b) => (a.student_count || 0) - (b.student_count || 0), render: (v) => <CountUp value={v || 0} /> },
                        {
                            key: 'mark', render: (_, r) => (r === most ? <span className="dash-pill dash-pill--good">{u('most')}</span>
                                : r === least ? <span className="dash-pill dash-pill--warn">{u('least')}</span> : null),
                        },
                    ]}
                />
            </DashCard>
        </div>
    );
};

export default PlatformAnalytics;
