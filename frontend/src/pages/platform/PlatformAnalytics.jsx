import React, { useState, useEffect } from 'react';
import {
    Card, Table, Tag, Statistic, Row, Col, Typography, Skeleton, Button,
    Space, Progress, Tooltip,
} from 'antd';
import {
    BankOutlined, TeamOutlined, RiseOutlined, BarChartOutlined,
    CheckCircleOutlined, PauseCircleOutlined, ReloadOutlined,
} from '@ant-design/icons';
import api from '../../api/axiosClient';

import { useTranslation } from 'react-i18next';
const { Title, Text } = Typography;

const PlatformAnalytics = () => {
    const { t } = useTranslation();
    const [institutions, setInstitutions] = useState([]);
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);

    const fetchData = async () => {
        setLoading(true);
        try {
            const [instRes, statsRes] = await Promise.allSettled([
                api.get('/platform/institutions'),
                api.get('/platform/dashboard'),
            ]);

            if (instRes.status === 'fulfilled') {
                setInstitutions(instRes.value.data || []);
            }
            if (statsRes.status === 'fulfilled') {
                setStats(statsRes.value.data?.stats || null);
            }
        } catch (err) {
            console.error('Analytics fetch error', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchData(); }, []);

    const columns = [
        {
            title: t("ui.platformAnalytics.institution"),
            dataIndex: 'name',
            key: 'name',
            render: (name) => <Text strong>{name}</Text>,
        },
        {
            title: t("ui.platformAnalytics.status"),
            dataIndex: 'is_active',
            key: 'is_active',
            render: (active) =>
                active
                    ? <Tag icon={<CheckCircleOutlined />} color="success">{t("ui.platformAnalytics.active")}</Tag>
                    : <Tag icon={<PauseCircleOutlined />} color="warning">{t("ui.platformAnalytics.inactive")}</Tag>,
        },
        {
            title: 'Branches',
            dataIndex: 'branch_count',
            key: 'branch_count',
            render: (v) => v ?? '—',
        },
        {
            title: t("ui.platformAnalytics.users"),
            dataIndex: 'user_count',
            key: 'user_count',
            render: (v) => v ?? '—',
        },
        {
            title: t("ui.platformAnalytics.plan"),
            dataIndex: 'plan',
            key: 'plan',
            render: (plan, record) => {
                const value = plan || record.subscription_tier;
                const color = { enterprise: 'purple', large: 'gold', medium: 'blue', small: 'green' }[value] || 'default';
                return <Tag color={color}>{value ? value.toUpperCase() : '—'}</Tag>;
            },
        },
    ];

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                <div>
                    <Title level={3} style={{ margin: 0 }}>{t("ui.platformAnalytics.title")}</Title>
                    <Text type="secondary">{t("ui.platformAnalytics.subtitle")}</Text>
                </div>
                <Tooltip title={t("ui.platformAnalytics.refresh")}>
                    <Button icon={<ReloadOutlined />} onClick={fetchData} loading={loading} />
                </Tooltip>
            </div>

            {/* Summary KPIs */}
            <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                {[
                    {
                        title: t("ui.platformAnalytics.total_institutions"),
                        value: stats?.total_institutions ?? institutions.length,
                        suffix: `/ ${stats?.active_institutions ?? institutions.filter(i => i.is_active).length} Active`,
                        icon: <BankOutlined />,
                        color: '#1A1A2E',
                    },
                    {
                        title: t("ui.platformAnalytics.total_users"),
                        value: stats?.total_users ?? '—',
                        icon: <TeamOutlined />,
                        color: '#52c41a',
                    },
                    {
                        title: t("ui.platformAnalytics.individual"),
                        value: stats?.individual_learners ?? '—',
                        icon: <RiseOutlined />,
                        color: '#faad14',
                    },
                    {
                        title: t("ui.platformAnalytics.health"),
                        value: stats?.system_health ?? 100,
                        suffix: '%',
                        icon: <BarChartOutlined />,
                        color: '#4F46E5',
                    },
                ].map((kpi, i) => (
                    <Col xs={12} sm={12} lg={6} key={i}>
                        <Card style={{ borderRadius: 10, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }} loading={loading}>
                            <Statistic
                                title={kpi.title}
                                value={kpi.value}
                                suffix={kpi.suffix}
                                prefix={kpi.icon}
                                styles={{ content: { color: kpi.color } }}
                            />
                        </Card>
                    </Col>
                ))}
            </Row>

            {/* System Health Bar */}
            <Card style={{ borderRadius: 10, marginBottom: 24 }}>
                <Text strong>{t("ui.platformAnalytics.health")}</Text>
                <Progress
                    percent={stats?.system_health ?? 100}
                    strokeColor={{ '0%': '#4F46E5', '100%': '#52c41a' }}
                    style={{ marginTop: 8 }}
                />
            </Card>

            {/* Institutions Table */}
            <Card
                title={<><BankOutlined /> {t("ui.platformAnalytics.all_institutions")}</>}
                style={{ borderRadius: 10, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}
            >
                {loading ? (
                    <Skeleton active paragraph={{ rows: 5 }} />
                ) : (
                    <Table scroll={{ x: 'max-content' }}
                        dataSource={institutions}
                        columns={columns}
                        rowKey="id"
                        pagination={{ pageSize: 10 }}
                        locale={{ emptyText: t("ui.platformAnalytics.none") }}
                    />
                )}
            </Card>
        </div>
    );
};

export default PlatformAnalytics;
