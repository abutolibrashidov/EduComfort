import React, { useCallback, useEffect, useState } from 'react';
import { Card, Table, Segmented, Typography, Tooltip, message } from 'antd';
import { useTranslation } from 'react-i18next';
import axiosClient from '../../api/axiosClient';
import { AdminPage, B, Pill } from '../../components/AdminPage';

const { Text } = Typography;

// Filter values are sent as-is; a trailing "." matches every action with that prefix
const FILTERS = ['', 'login.', 'password.', 'impersonate', 'register'];

const tone = (action) => {
    if (action === 'login.failed' || action === 'refresh.reuse_detected') return { bg: '#fee2e2', color: '#991b1b' };
    if (action === 'impersonate' || action.startsWith('password.')) return { bg: '#fef3c7', color: '#92400e' };
    return { bg: '#dbeafe', color: B.deep };
};

// "Mozilla/5.0 (Windows NT 10.0; ...) Chrome/131..." -> "Chrome · Windows"
const shortDevice = (ua) => {
    if (!ua) return '—';
    const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome'
        : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : null;
    const os = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS'
        : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
    return [browser, os].filter(Boolean).join(' · ') || ua.slice(0, 32);
};

// Server times are UTC; shown in the viewer's local time as 27.11.2026, 21:46
const formatTime = (v) => {
    const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(v) ? v : `${v}Z`);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const AuditLog = () => {
    const { t } = useTranslation();
    const [filter, setFilter] = useState('');
    const [page, setPage] = useState(1);
    const [data, setData] = useState({ items: [], total: 0 });
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const params = { page, page_size: 25, ...(filter ? { action: filter } : {}) };
            const res = await axiosClient.get('/admin/audit-logs', { params });
            setData(res.data);
        } catch {
            message.error(t('pub.audit.loadError'));
        } finally {
            setLoading(false);
        }
    }, [page, filter, t]);

    useEffect(() => { load(); }, [load]);

    const columns = [
        {
            title: t('pub.audit.col.time'), dataIndex: 'created_at', key: 'time', width: 170,
            render: (v) => v ? <Text>{formatTime(v)}</Text> : '—',
        },
        {
            title: t('pub.audit.col.event'), dataIndex: 'action', key: 'action',
            render: (a) => <Pill {...tone(a)}>{t(`pub.audit.actions.${a.replace(/\./g, '_')}`, { defaultValue: a })}</Pill>,
        },
        {
            title: t('pub.audit.col.user'), key: 'user',
            render: (_, r) => r.user_name
                ? <Text strong>{r.user_name}</Text>
                : <Text type="secondary">{r.details?.login || '—'}</Text>,
        },
        {
            title: t('pub.audit.col.actor'), dataIndex: 'actor_name', key: 'actor',
            render: (v) => v || <Text type="secondary">—</Text>,
        },
        { title: t('pub.audit.col.ip'), dataIndex: 'ip', key: 'ip', render: (v) => v || '—' },
        {
            title: t('pub.audit.col.device'), dataIndex: 'user_agent', key: 'device',
            render: (ua) => <Tooltip title={ua}><Text>{shortDevice(ua)}</Text></Tooltip>,
        },
    ];

    return (
        <AdminPage title={t('pub.audit.title')} subtitle={t('pub.audit.subtitle')}>
            <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
                <div style={{ overflowX: 'auto', marginBottom: 16 }}>
                    <Segmented
                        value={filter}
                        onChange={(v) => { setFilter(v); setPage(1); }}
                        options={FILTERS.map((f) => ({ value: f, label: f ? t(`pub.audit.groups.${f.replace(/\.$/, '')}`) : t('pub.audit.all') }))}
                    />
                </div>
                <Table
                    columns={columns}
                    dataSource={data.items}
                    rowKey="id"
                    loading={loading}
                    locale={{ emptyText: t('pub.audit.empty') }}
                    pagination={{
                        current: page, pageSize: 25, total: data.total, showSizeChanger: false,
                        onChange: setPage, showTotal: (count) => t('pub.audit.total', { count }),
                    }}
                    scroll={{ x: 760 }}
                />
            </Card>
        </AdminPage>
    );
};

export default AuditLog;
