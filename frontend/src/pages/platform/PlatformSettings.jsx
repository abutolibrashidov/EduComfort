import React, { useState, useEffect } from 'react';
import {
    Card, Form, Input, Switch, Button, message, Divider,
    Typography, Row, Col, Tag, Alert, InputNumber, Spin,
} from 'antd';
import {
    SettingOutlined, GlobalOutlined, MailOutlined, WarningOutlined,
    SaveOutlined, PoweroffOutlined, DollarOutlined,
} from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';

import { useTranslation } from 'react-i18next';
const { Title, Text } = Typography;

const SETTINGS_KEY = 'platform_settings';

const defaultSettings = {
    platform_name: 'EduComfort',
    support_email: 'support@educomfort.uz',
    default_language: 'uz',
    maintenance_mode: false,
    allow_self_registration: true,
    show_leaderboards: true,
    max_institutions: 100,
};

const PlatformSettings = () => {
    const { t } = useTranslation();
    const stored = (() => {
        try { return { ...defaultSettings, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; }
        catch { return defaultSettings; }
    })();

    const [maintenanceMode, setMaintenanceMode] = useState(stored.maintenance_mode);
    const [selfReg, setSelfReg] = useState(stored.allow_self_registration);
    const [leaderboards, setLeaderboards] = useState(stored.show_leaderboards);
    const [saving, setSaving] = useState(false);
    const [form] = Form.useForm();

    // ── Plan Pricing ──────────────────────────────────────────────────
    const [priceForm] = Form.useForm();
    const [pricesLoading, setPricesLoading] = useState(true);
    const [pricesSaving, setPricesSaving] = useState(false);

    useEffect(() => {
        axiosClient.get('/platform/settings/prices')
            .then(({ data }) => {
                priceForm.setFieldsValue({
                    small_price: data.small_price,
                    medium_price: data.medium_price,
                    large_price: data.large_price,
                    enterprise_price: data.enterprise_price,
                    small_limit: data.small_limit,
                    medium_limit: data.medium_limit,
                    large_limit: data.large_limit,
                    enterprise_limit: data.enterprise_limit,
                });
            })
            .catch(() => message.warning(t("ui.platformSettings.load_failed")))
            .finally(() => setPricesLoading(false));
    }, [priceForm]);

    const savePrices = async (values) => {
        setPricesSaving(true);
        try {
            await axiosClient.put('/platform/settings/prices', {
                small_price: values.small_price,
                medium_price: values.medium_price,
                large_price: values.large_price,
                enterprise_price: values.enterprise_price,
                small_limit: values.small_limit,
                medium_limit: values.medium_limit,
                large_limit: values.large_limit,
                enterprise_limit: values.enterprise_limit,
            });
            message.success(t("ui.platformSettings.plans_saved"));
        } catch {
            message.error(t("ui.platformSettings.plans_failed"));
        } finally {
            setPricesSaving(false);
        }
    };
    // ──────────────────────────────────────────────────────────────────

    const onFinish = async (values) => {
        setSaving(true);
        try {
            const settings = {
                ...values,
                maintenance_mode: maintenanceMode,
                allow_self_registration: selfReg,
                show_leaderboards: leaderboards,
            };
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
            message.success(t("ui.platformSettings.saved"));
        } catch (err) {
            message.error(t("ui.platformSettings.save_failed"));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div>
            <div style={{ marginBottom: 24 }}>
                <Title level={3} style={{ margin: 0 }}>{t("ui.platformSettings.title")}</Title>
                <Text type="secondary">{t("ui.platformSettings.subtitle")}</Text>
            </div>

            {maintenanceMode && (
                <Alert
                    message="Maintenance Mode is ON"
                    description={t("ui.platformSettings.maintenance_warn")}
                    type="warning"
                    icon={<WarningOutlined />}
                    showIcon
                    style={{ marginBottom: 20 }}
                />
            )}

            {/* ── Plan Pricing Card ─────────────────────────────────── */}
            <Card
                title={<><DollarOutlined style={{ marginRight: 8 }} />Subscription Plan Settings (Price & Student Limit)</>}
                style={{ borderRadius: 10, marginBottom: 24 }}
                extra={<Tag color="blue">{t("ui.platformSettings.live")}</Tag>}
            >
                {pricesLoading ? (
                    <Spin />
                ) : (
                    <Form form={priceForm} layout="vertical" onFinish={savePrices}>
                        <Row gutter={24}>
                            {/* Small Plan */}
                            <Col xs={24} sm={12} lg={6}>
                                <div style={{ marginBottom: 16 }}>
                                    <Tag color="green" style={{ marginBottom: 8 }}>{t("ui.platformSettings.small_plan")}</Tag>
                                    <Form.Item
                                        label="Monthly Price ($)"
                                        name="small_price"
                                        rules={[{ required: true, message: 'Required' }]}
                                    >
                                        <InputNumber prefix="$" min={0} precision={2} style={{ width: '100%' }} />
                                    </Form.Item>
                                    <Form.Item
                                        label={t("ui.platformSettings.student_limit")}
                                        name="small_limit"
                                        rules={[{ required: true, message: 'Required' }]}
                                    >
                                        <InputNumber min={1} style={{ width: '100%' }} />
                                    </Form.Item>
                                </div>
                            </Col>

                            {/* Medium Plan */}
                            <Col xs={24} sm={12} lg={6}>
                                <div style={{ marginBottom: 16 }}>
                                    <Tag color="blue" style={{ marginBottom: 8 }}>{t("ui.platformSettings.medium_plan")}</Tag>
                                    <Form.Item
                                        label="Monthly Price ($)"
                                        name="medium_price"
                                        rules={[{ required: true, message: 'Required' }]}
                                    >
                                        <InputNumber prefix="$" min={0} precision={2} style={{ width: '100%' }} />
                                    </Form.Item>
                                    <Form.Item
                                        label={t("ui.platformSettings.student_limit")}
                                        name="medium_limit"
                                        rules={[{ required: true, message: 'Required' }]}
                                    >
                                        <InputNumber min={1} style={{ width: '100%' }} />
                                    </Form.Item>
                                </div>
                            </Col>

                            {/* Large Plan */}
                            <Col xs={24} sm={12} lg={6}>
                                <div style={{ marginBottom: 16 }}>
                                    <Tag color="gold" style={{ marginBottom: 8 }}>{t("ui.platformSettings.large_plan")}</Tag>
                                    <Form.Item
                                        label="Monthly Price ($)"
                                        name="large_price"
                                        rules={[{ required: true, message: 'Required' }]}
                                    >
                                        <InputNumber prefix="$" min={0} precision={2} style={{ width: '100%' }} />
                                    </Form.Item>
                                    <Form.Item
                                        label={t("ui.platformSettings.student_limit")}
                                        name="large_limit"
                                        rules={[{ required: true, message: 'Required' }]}
                                    >
                                        <InputNumber min={1} style={{ width: '100%' }} />
                                    </Form.Item>
                                </div>
                            </Col>

                            {/* Enterprise Plan */}
                            <Col xs={24} sm={12} lg={6}>
                                <div style={{ marginBottom: 16 }}>
                                    <Tag color="purple" style={{ marginBottom: 8 }}>{t("ui.platformSettings.enterprise_plan")}</Tag>
                                    <Form.Item
                                        label="Monthly Price ($)"
                                        name="enterprise_price"
                                        rules={[{ required: true, message: 'Required' }]}
                                    >
                                        <InputNumber prefix="$" min={0} precision={2} style={{ width: '100%' }} />
                                    </Form.Item>
                                    <Form.Item
                                        label={t("ui.platformSettings.student_limit")}
                                        name="enterprise_limit"
                                        rules={[{ required: true, message: 'Required' }]}
                                    >
                                        <InputNumber min={1} style={{ width: '100%' }} />
                                    </Form.Item>
                                </div>
                            </Col>
                        </Row>
                        <Button
                            type="primary"
                            htmlType="submit"
                            icon={<SaveOutlined />}
                            loading={pricesSaving}
                            style={{ background: '#1A1A2E' }}
                        >
                            Save Plan Settings
                        </Button>
                    </Form>
                )}
            </Card>
            {/* ─────────────────────────────────────────────────────── */}

            <Form
                form={form}
                layout="vertical"
                initialValues={stored}
                onFinish={onFinish}
            >
                <Row gutter={[24, 0]}>
                    {/* --- General --- */}
                    <Col xs={24} md={12}>
                        <Card
                            title={<><GlobalOutlined /> {t("ui.platformSettings.general")}</>}
                            style={{ borderRadius: 10, marginBottom: 24 }}
                        >
                            <Form.Item label={t("ui.platformSettings.platform_name")} name="platform_name">
                                <Input prefix={<GlobalOutlined />} size="large" />
                            </Form.Item>
                            <Form.Item label={t("ui.platformSettings.support_email")} name="support_email">
                                <Input prefix={<MailOutlined />} size="large" type="email" />
                            </Form.Item>
                            <Form.Item label={t("ui.platformSettings.default_language")} name="default_language">
                                <Input size="large" placeholder="uz / en / ru" />
                            </Form.Item>
                            <Form.Item label={t("ui.platformSettings.max_institutions")} name="max_institutions">
                                <Input size="large" type="number" min={1} />
                            </Form.Item>
                        </Card>
                    </Col>

                    {/* --- Feature Flags --- */}
                    <Col xs={24} md={12}>
                        <Card
                            title={<><SettingOutlined /> {t("ui.platformSettings.feature_flags")}</>}
                            style={{ borderRadius: 10, marginBottom: 24 }}
                        >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                                {/* Maintenance Mode */}
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div>
                                        <Text strong><PoweroffOutlined /> {t("ui.platformSettings.maintenance")}</Text>
                                        <br />
                                        <Text type="secondary" style={{ fontSize: 12 }}>
                                            Lock platform to admins only
                                        </Text>
                                    </div>
                                    <Switch
                                        checked={maintenanceMode}
                                        onChange={setMaintenanceMode}
                                        checkedChildren={t("ui.platformSettings.on")}
                                        unCheckedChildren={t("ui.platformSettings.off")}
                                        style={{ background: maintenanceMode ? '#ff4d4f' : undefined }}
                                    />
                                </div>

                                <Divider style={{ margin: '0' }} />

                                {/* Self Registration */}
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div>
                                        <Text strong>{t("ui.platformSettings.self_registration")}</Text>
                                        <br />
                                        <Text type="secondary" style={{ fontSize: 12 }}>
                                            Allow public sign-ups
                                        </Text>
                                    </div>
                                    <Switch
                                        checked={selfReg}
                                        onChange={setSelfReg}
                                        checkedChildren={t("ui.platformSettings.on")}
                                        unCheckedChildren={t("ui.platformSettings.off")}
                                    />
                                </div>

                                <Divider style={{ margin: '0' }} />

                                {/* Leaderboards */}
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div>
                                        <Text strong>{t("ui.platformSettings.leaderboards")}</Text>
                                        <br />
                                        <Text type="secondary" style={{ fontSize: 12 }}>
                                            Show student leaderboards
                                        </Text>
                                    </div>
                                    <Switch
                                        checked={leaderboards}
                                        onChange={setLeaderboards}
                                        checkedChildren={t("ui.platformSettings.on")}
                                        unCheckedChildren={t("ui.platformSettings.off")}
                                    />
                                </div>
                            </div>
                        </Card>

                        {/* System Info */}
                        <Card
                            title={t("ui.platformSettings.system_info")}
                            style={{ borderRadius: 10 }}
                        >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <div><Text type="secondary">{t("ui.platformSettings.environment")}</Text> <Tag color="green">Production</Tag></div>
                                <div><Text type="secondary">{t("ui.platformSettings.version")}</Text> <Tag>EduComfort v1.0</Tag></div>
                                <div><Text type="secondary">{t("ui.platformSettings.database")}</Text> <Tag color="blue">PostgreSQL</Tag></div>
                                <div>
                                    <Text type="secondary">{t("ui.platformSettings.owner")}</Text>{' '}
                                    <Tag color="purple">Abutolib Rashidov</Tag>
                                </div>
                            </div>
                        </Card>
                    </Col>
                </Row>

                <Button
                    type="primary"
                    htmlType="submit"
                    icon={<SaveOutlined />}
                    loading={saving}
                    size="large"
                    style={{ background: '#1A1A2E', minWidth: 200 }}
                >
                    Save Settings
                </Button>
            </Form>
        </div>
    );
};

export default PlatformSettings;
