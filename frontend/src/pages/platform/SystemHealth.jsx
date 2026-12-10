import React, { useEffect, useState } from 'react';
import { Card, Progress, List, Alert, Badge, Tag, Button, Spin, Descriptions } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { getSystemHealth } from '../../services/platformService';

import { useTranslation } from 'react-i18next';

const STATUS_COLOR = { operational: 'green', local: 'blue', down: 'red' };

const formatUptime = (seconds) => {
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    return [d && `${d}d`, (d || h) && `${h}h`, `${m}m`].filter(Boolean).join(' ');
};

const SystemHealth = () => {
    const { t } = useTranslation();
    const [health, setHealth] = useState(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);

    const fetchHealth = async () => {
        setLoading(true);
        try {
            setHealth(await getSystemHealth());
            setFailed(false);
        } catch {
            setFailed(true);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchHealth(); }, []);

    const res = health?.resources;

    return (
        <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0 }}>{t("ui.systemHealth.title")}</h2>
                <Button icon={<ReloadOutlined />} onClick={fetchHealth} loading={loading}>{t("ui.systemHealth.refresh")}</Button>
            </div>

            {failed && <Alert style={{ marginTop: 24 }} type="error" showIcon message={t("ui.systemHealth.load_failed")} />}
            {health?.status === 'down' && <Alert style={{ marginTop: 24 }} type="error" showIcon message={t("ui.systemHealth.db_down")} />}
            {health?.maintenance_mode && <Alert style={{ marginTop: 24 }} type="warning" showIcon message={t("ui.systemHealth.maintenance_on")} />}

            {!health && loading ? <Spin style={{ display: 'block', marginTop: 48 }} /> : health && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24, marginTop: 24 }}>
                    <Card title={t("ui.systemHealth.resources")}>
                        <div style={{ marginBottom: 16 }}>
                            <span>{t("ui.systemHealth.cpu")}</span>
                            <Progress percent={res.cpu_load_percent} strokeColor={res.cpu_load_percent > 80 ? 'orange' : undefined} />
                        </div>
                        <div style={{ marginBottom: 16 }}>
                            <span>{t("ui.systemHealth.memory")}</span>
                            <Progress percent={res.system_memory_percent} strokeColor={res.system_memory_percent > 85 ? 'orange' : undefined} />
                        </div>
                        <Descriptions column={1} size="small">
                            <Descriptions.Item label={t("ui.systemHealth.process_memory")}>
                                {res.process_memory_mb} MB (heap {res.heap_used_mb} / {res.heap_total_mb} MB)
                            </Descriptions.Item>
                            <Descriptions.Item label={t("ui.systemHealth.uptime")}>{formatUptime(res.uptime_seconds)}</Descriptions.Item>
                            <Descriptions.Item label="Node.js">{res.node_version}</Descriptions.Item>
                            <Descriptions.Item label={t("ui.systemHealth.checked_at")}>{new Date(health.checked_at).toLocaleTimeString()}</Descriptions.Item>
                        </Descriptions>
                    </Card>

                    <Card title={t("ui.systemHealth.services")}>
                        <List
                            itemLayout="horizontal"
                            dataSource={health.services}
                            renderItem={item => (
                                <List.Item>
                                    <List.Item.Meta
                                        avatar={<Badge status={item.status === 'down' ? 'error' : 'success'} />}
                                        title={item.name}
                                        description={item.latency_ms != null ? t("ui.systemHealth.latency_ms", { p1: item.latency_ms }) : null}
                                    />
                                    <Tag color={STATUS_COLOR[item.status] || 'default'}>{item.status.toUpperCase()}</Tag>
                                </List.Item>
                            )}
                        />
                    </Card>
                </div>
            )}
        </div>
    );
};

export default SystemHealth;
