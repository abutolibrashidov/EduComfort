import React from 'react';
import { Card, Col, Row, Table, Input, Tag, Button, message, Typography, Avatar, Empty, Tooltip } from 'antd';
import { SearchOutlined, DownloadOutlined, MailOutlined, ReloadOutlined, RiseOutlined, CalendarOutlined, CopyOutlined } from '@ant-design/icons';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { getWaitlist } from '../../services/platformService';

import { useTranslation } from 'react-i18next';
const { Title, Text } = Typography;

const DAY = 24 * 60 * 60 * 1000;
const AVATAR_COLORS = ['#4F46E5', '#6d3df0', '#10b981', '#f59e0b', '#ec4899', '#0ea5e9'];

const relativeTime = (iso) => {
    if (!iso) return '—';
    const diff = Date.now() - new Date(iso).getTime();
    if (diff < 60 * 1000) return 'just now';
    if (diff < 60 * 60 * 1000) return `${Math.floor(diff / 60000)} min ago`;
    if (diff < DAY) return `${Math.floor(diff / 3600000)} h ago`;
    if (diff < 30 * DAY) return `${Math.floor(diff / DAY)} d ago`;
    return new Date(iso).toLocaleDateString();
};

const StatCard = ({ icon, label, value, color }) => (
    <Card variant="borderless" style={{ borderRadius: 16, boxShadow: '0 1px 2px rgba(15,23,42,0.06), 0 4px 16px rgba(15,23,42,0.04)' }}
        styles={{ body: { padding: 18, display: 'flex', alignItems: 'center', gap: 14 } }}>
        <div style={{
            width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center', fontSize: 20,
            color, background: `${color}14`, flex: 'none',
        }}>
            {icon}
        </div>
        <div style={{ minWidth: 0 }}>
            <Text type="secondary" style={{ fontSize: 13 }}>{label}</Text>
            <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.15, color: '#0f172a' }}>{value}</div>
        </div>
    </Card>
);

const Waitlist = () => {
    const { t } = useTranslation();
    const isMobile = useIsMobile();
    const [entries, setEntries] = React.useState([]);
    const [loading, setLoading] = React.useState(true);
    const [searchText, setSearchText] = React.useState('');

    const load = React.useCallback(() => {
        setLoading(true);
        getWaitlist()
            .then(setEntries)
            .catch(() => message.error('Failed to fetch waitlist'))
            .finally(() => setLoading(false));
    }, []);

    React.useEffect(load, [load]);

    const filtered = entries.filter(e => e.email.toLowerCase().includes(searchText));
    const since = (ms) => entries.filter(e => e.created_at && Date.now() - new Date(e.created_at).getTime() < ms).length;

    const exportCsv = () => {
        const rows = [['email', 'source', 'created_at'], ...filtered.map(e => [e.email, e.source, e.created_at])];
        const blob = new Blob([rows.map(r => r.join(',')).join('\n')], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `waitlist-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const copyEmails = async () => {
        try {
            await navigator.clipboard.writeText(filtered.map(e => e.email).join(', '));
            message.success(t("ui.waitlist.copied", { p1: filtered.length }));
        } catch {
            message.error(t("ui.waitlist.copy_failed"));
        }
    };

    const columns = [
        {
            title: t("ui.waitlist.email"), dataIndex: 'email', key: 'email',
            render: (email) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Avatar style={{ background: AVATAR_COLORS[email.charCodeAt(0) % AVATAR_COLORS.length], fontWeight: 700, flex: 'none' }}>
                        {email[0].toUpperCase()}
                    </Avatar>
                    <Text strong copyable={{ text: email, tooltips: ['Copy', 'Copied'] }}>{email}</Text>
                </div>
            ),
        },
        {
            title: t("ui.waitlist.source"), dataIndex: 'source', key: 'source',
            render: (source) => <Tag color="geekblue" style={{ borderRadius: 999, paddingInline: 10, textTransform: 'capitalize' }}>{source}</Tag>,
        },
        {
            title: t("ui.waitlist.joined"), dataIndex: 'created_at', key: 'created_at',
            render: (d) => (
                <Tooltip title={d ? new Date(d).toLocaleString() : ''}>
                    <Text type="secondary">{relativeTime(d)}</Text>
                </Tooltip>
            ),
            sorter: (a, b) => new Date(a.created_at) - new Date(b.created_at),
            defaultSortOrder: 'descend',
        },
    ];

    return (
        <div style={{ padding: isMobile ? 12 : 24, maxWidth: 1200 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
                <div style={{
                    width: 48, height: 48, borderRadius: 14, display: 'grid', placeItems: 'center', flex: 'none',
                    color: '#fff', fontSize: 22, background: 'linear-gradient(135deg, #4F46E5, #6d3df0)',
                    boxShadow: '0 8px 20px rgba(79, 70, 229,0.25)',
                }}>
                    <MailOutlined />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <Title level={3} style={{ margin: 0 }}>{t("ui.waitlist.title")}</Title>
                    <Text type="secondary">{t("ui.waitlist.subtitle")}</Text>
                </div>
                <Tooltip title={t("ui.waitlist.refresh")}>
                    <Button shape="circle" icon={<ReloadOutlined />} onClick={load} loading={loading} />
                </Tooltip>
            </div>

            <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
                <Col xs={24} sm={8}><StatCard icon={<MailOutlined />} label={t("ui.waitlist.total")} value={entries.length} color="#4F46E5" /></Col>
                <Col xs={12} sm={8}><StatCard icon={<RiseOutlined />} label={t("ui.waitlist.last7")} value={since(7 * DAY)} color="#10b981" /></Col>
                <Col xs={12} sm={8}><StatCard icon={<CalendarOutlined />} label={t("ui.waitlist.today")} value={since(DAY)} color="#6d3df0" /></Col>
            </Row>

            <Card variant="borderless" style={{ borderRadius: 16, boxShadow: '0 1px 2px rgba(15,23,42,0.06), 0 4px 16px rgba(15,23,42,0.04)' }}
                styles={{ body: { padding: isMobile ? 12 : 20 } }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                    <Input
                        size="large"
                        placeholder={t("ui.waitlist.search_ph")}
                        prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value.toLowerCase())}
                        style={{ flex: 1, minWidth: 200, borderRadius: 10 }}
                        allowClear
                    />
                    <Button size="large" icon={<CopyOutlined />} onClick={copyEmails} disabled={!filtered.length} style={{ borderRadius: 10 }}>
                        {!isMobile && 'Copy emails'}
                    </Button>
                    <Button size="large" type="primary" icon={<DownloadOutlined />} onClick={exportCsv} disabled={!filtered.length} style={{ borderRadius: 10 }}>
                        {!isMobile && 'Export CSV'}
                    </Button>
                </div>
                <Table
                    rowKey="id"
                    columns={columns}
                    dataSource={filtered}
                    loading={loading}
                    scroll={{ x: 'max-content' }}
                    pagination={{ pageSize: 20, hideOnSinglePage: true, showTotal: (total) => `${total} emails` }}
                    locale={{
                        emptyText: (
                            <Empty
                                image={Empty.PRESENTED_IMAGE_SIMPLE}
                                description={searchText ? 'No emails match your search' : 'No one has joined the waitlist yet'}
                            />
                        ),
                    }}
                />
            </Card>
        </div>
    );
};

export default Waitlist;
