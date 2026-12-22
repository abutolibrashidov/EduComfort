import React, { useState, useEffect, useCallback } from 'react';
import {
    Card, Table, Tag, Button, Modal, Form, Input, InputNumber,
    Select, Space, Flex, Tooltip, message, Popconfirm, Typography, Badge,
    Row, Col, Divider, Alert
} from 'antd';
import { AnimatedStatistic as Statistic } from '../../components/panel/CountUp';
import {
    CheckCircleOutlined, StopOutlined, DollarOutlined, SendOutlined,
    UnlockOutlined, LockOutlined, BellOutlined, ReloadOutlined,
    CreditCardOutlined, PhoneOutlined
} from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

const { Title, Text } = Typography;
const { Option } = Select;

const planColors = {
    small: { color: '#52c41a', get label() { return i18n.t("ui.platformSubscriptions.kichik_markaz"); } },
    medium: { color: '#4F46E5', get label() { return i18n.t("ui.platformSubscriptions.orta_markaz"); } },
    large: { color: '#722ed1', get label() { return i18n.t("ui.platformSubscriptions.yirik_markaz"); } },
    enterprise: { color: '#fa8c16', label: '🏢 Korporativ' },
};

const statusColors = {
    active: 'green',
    expired: 'red',
    cancelled: 'orange',
    trial: 'blue',
};
const statusLabels = {
    get active() { return i18n.t("ui.common.faol"); },
    get expired() { return i18n.t("ui.common.muddati_otgan"); },
    get cancelled() { return i18n.t("ui.platformSubscriptions.bekor_qilingan"); },
    get trial() { return i18n.t("ui.platformSubscriptions.sinov"); },
};

const PlatformSubscriptions = () => {
    const { t } = useTranslation();
    const [subscriptions, setSubscriptions] = useState([]);
    const [institutions, setInstitutions] = useState([]);
    const [plans, setPlans] = useState([]);
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState({});
    const [subscribeModal, setSubscribeModal] = useState({ open: false, institution: null });
    const [form] = Form.useForm();

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const [subsRes, instRes, plansRes] = await Promise.allSettled([
                axiosClient.get('/billing/subscriptions'),
                axiosClient.get('/platform/institutions'),
                axiosClient.get('/billing/plans'),
            ]);
            if (subsRes.status === 'fulfilled') setSubscriptions(subsRes.value.data || []);
            if (instRes.status === 'fulfilled') setInstitutions(instRes.value.data || []);
            if (plansRes.status === 'fulfilled') setPlans(plansRes.value.data || []);
        } catch (err) {
            message.error(t("ui.platformSubscriptions.malumotlar_yuklanishda_xato"));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchData(); }, [fetchData]);

    // Institutions without subscription
    const unsubscribedInstitutions = institutions.filter(
        inst => !subscriptions.find(s => s.institution_id === inst.id)
    );

    // Summary stats
    const activeCount = subscriptions.filter(s => s.status === 'active').length;
    const blockedCount = subscriptions.filter(s => !s.is_active).length;
    const monthlyIncome = subscriptions
        .filter(s => s.status === 'active')
        .reduce((sum, s) => sum + (s.monthly_price || 0), 0);

    // ── Actions ──────────────────────────────────────────────────

    const handleSubscribe = async (values) => {
        const instId = subscribeModal.institution?.id;
        if (!instId) return;
        try {
            await axiosClient.post(`/billing/institutions/${instId}/subscribe`, {
                plan: values.plan,
                monthly_price: values.monthly_price,
                contact_phone: values.contact_phone,
            });
            message.success(t("ui.platformSubscriptions.obuna_muvaffaqiyatli_tayinlandi"));
            setSubscribeModal({ open: false, institution: null });
            form.resetFields();
            fetchData();
        } catch (err) {
            message.error(err.response?.data?.detail || t("ui.common.xato_yuz_berdi"));
        }
    };

    const setAction = (key, val) => setActionLoading(prev => ({ ...prev, [key]: val }));

    const recordPayment = async (institutionId, instName) => {
        setAction(`pay_${institutionId}`, true);
        try {
            await axiosClient.post(`/billing/institutions/${institutionId}/record-payment`);
            message.success(t("ui.platformSubscriptions.tolovi_qabul_qilindi_sms_yuborildi", { instName }));
            fetchData();
        } catch (err) {
            message.error(err.response?.data?.detail || t("ui.common.xato_yuz_berdi"));
        } finally {
            setAction(`pay_${institutionId}`, false);
        }
    };

    const unblock = async (institutionId, instName) => {
        setAction(`unblock_${institutionId}`, true);
        try {
            await axiosClient.post(`/billing/institutions/${institutionId}/unblock`);
            message.success(t("ui.platformSubscriptions.blokdan_chiqarildi", { instName }));
            fetchData();
        } catch (err) {
            message.error(err.response?.data?.detail || t("ui.platformSubscriptions.blokni_olib_tashlashda_xato"));
        } finally {
            setAction(`unblock_${institutionId}`, false);
        }
    };

    const blockManual = async (institutionId, instName) => {
        setAction(`block_${institutionId}`, true);
        try {
            await axiosClient.post(`/billing/institutions/${institutionId}/block`);
            message.warning(`🔒 "${instName}" bloklandi`);
            fetchData();
        } catch (err) {
            message.error(err.response?.data?.detail || t("ui.platformSubscriptions.bloklashda_xato"));
        } finally {
            setAction(`block_${institutionId}`, false);
        }
    };

    const sendTestSms = async (institutionId, instName) => {
        setAction(`sms_${institutionId}`, true);
        try {
            const res = await axiosClient.post(`/billing/institutions/${institutionId}/send-test-sms`);
            if (res.data.muvaffaqiyat) {
                message.success(t("ui.platformSubscriptions.ga_test_sms_yuborildi", { instName }));
            } else {
                message.warning(t("ui.platformSubscriptions.sms_yuborilmadi_server_loglarini_tekshiring"));
            }
        } catch (err) {
            message.error(err.response?.data?.detail || t("ui.platformSubscriptions.sms_yuborishda_xato"));
        } finally {
            setAction(`sms_${institutionId}`, false);
        }
    };

    // ── Columns ──────────────────────────────────────────────────

    const columns = [
        {
            title: t("ui.common.muassasa"),
            dataIndex: 'institution_name',
            key: 'institution_name',
            render: (name, row) => (
                <Flex vertical gap={0}>
                    <Text strong>{name}</Text>
                    {!row.is_active && (
                        <Tag color="red" icon={<LockOutlined />} style={{ fontSize: 11 }}>
                           {t("ui.platformSubscriptions.tizim_bloklangan")}
                        </Tag>
                    )}
                </Flex>
            ),
        },
        {
            title: t("ui.platformSubscriptions.reja"),
            dataIndex: 'plan',
            key: 'plan',
            render: (plan) => {
                const p = planColors[plan] || { color: '#999', label: plan };
                return <Tag color={p.color} style={{ fontWeight: 600 }}>{p.label}</Tag>;
            },
        },
        {
            title: t("ui.common.holat"),
            dataIndex: 'status',
            key: 'status',
            render: (st) => (
                <Tag color={statusColors[st] || 'default'}>
                    {statusLabels[st] || st}
                </Tag>
            ),
        },
        {
            title: t("ui.common.oylik_tolov"),
            dataIndex: 'monthly_price',
            key: 'monthly_price',
            render: (v) => v ? t("ui.platformSubscriptions.som", { v0: parseInt(v).toLocaleString('uz') }) : '—',
        },
        {
            title: t("ui.platformSubscriptions.keyingi_tolov"),
            dataIndex: 'next_billing_date',
            key: 'next_billing_date',
            render: (d) => {
                if (!d) return <Text type="secondary">—</Text>;
                const date = new Date(d);
                const now = new Date();
                const daysLeft = Math.ceil((date - now) / (1000 * 60 * 60 * 24));
                const isOverdue = daysLeft < 0;
                const isSoon = daysLeft >= 0 && daysLeft <= 3;
                return (
                    <Flex vertical gap={0}>
                        <Text style={{ color: isOverdue ? '#ff4d4f' : isSoon ? '#faad14' : undefined }}>
                            {date.toLocaleDateString('uz-UZ')}
                        </Text>
                        {isOverdue ? (
                            <Tag color="red" style={{ fontSize: 10 }}>{t("ui.common.muddati_otgan")}</Tag>
                        ) : isSoon ? (
                            <Tag color="orange" style={{ fontSize: 10 }}>{daysLeft} {t("ui.platformSubscriptions.kun_qoldi")}</Tag>
                        ) : (
                            <Text type="secondary" style={{ fontSize: 11 }}>{daysLeft} {t("ui.common.kun")}</Text>
                        )}
                    </Flex>
                );
            },
        },
        {
            title: t("ui.platformSubscriptions.sms_raqam"),
            dataIndex: 'contact_phone',
            key: 'contact_phone',
            render: (v) => v ? <Text code>{v}</Text> : <Text type="secondary">—</Text>,
        },
        {
            title: t("ui.platformSubscriptions.oxirgi_tolov"),
            dataIndex: 'payment_received_at',
            key: 'payment_received_at',
            render: (d) => d
                ? new Date(d).toLocaleDateString('uz-UZ')
                : <Text type="secondary">{t("ui.platformSubscriptions.hali_tolanmagan")}</Text>,
        },
        {
            title: t("ui.common.amallar"),
            key: 'actions',
            fixed: 'right',
            width: 220,
            render: (_, row) => (
                <Space wrap size={4}>
                    {/* To'lov qabul qilish */}
                    <Tooltip title={t("ui.platformSubscriptions.tolov_qabul_qilindi")}>
                        <Popconfirm
                            title={t("ui.platformSubscriptions.dan_tolov_qabul_qilindimi", { institution_name: row.institution_name })}
                            onConfirm={() => recordPayment(row.institution_id, row.institution_name)}
                            okText={t("ui.platformSubscriptions.ha_tasdiqlash")}
                            cancelText={t("ui.common.yoq")}
                        >
                            <Button
                                type="primary"
                                size="small"
                                icon={<CheckCircleOutlined />}
                                loading={actionLoading[`pay_${row.institution_id}`]}
                                style={{ background: '#52c41a', borderColor: '#52c41a' }}
                            >
                               {t("ui.platformSubscriptions.tolov")}
                            </Button>
                        </Popconfirm>
                    </Tooltip>

                    {/* Blokdan chiqarish yoki bloklash */}
                    {!row.is_active ? (
                        <Tooltip title={t("ui.platformSubscriptions.tizimni_faollashtirish")}>
                            <Button
                                size="small"
                                icon={<UnlockOutlined />}
                                onClick={() => unblock(row.institution_id, row.institution_name)}
                                loading={actionLoading[`unblock_${row.institution_id}`]}
                                style={{ color: '#4F46E5', borderColor: '#4F46E5' }}
                            >
                               {t("ui.platformSubscriptions.ochish")}
                            </Button>
                        </Tooltip>
                    ) : (
                        <Tooltip title={t("ui.platformSubscriptions.tizimni_bloklash")}>
                            <Popconfirm
                                title={t("ui.platformSubscriptions.tizimini_bloklamoqchimisiz", { institution_name: row.institution_name })}
                                onConfirm={() => blockManual(row.institution_id, row.institution_name)}
                                okText={t("ui.platformSubscriptions.ha_bloklash")}
                                cancelText={t("ui.common.yoq")}
                                okButtonProps={{ danger: true }}
                            >
                                <Button
                                    size="small"
                                    icon={<LockOutlined />}
                                    loading={actionLoading[`block_${row.institution_id}`]}
                                    danger
                                >
                                   {t("ui.platformSubscriptions.bloklash")}
                                </Button>
                            </Popconfirm>
                        </Tooltip>
                    )}

                    {/* Test SMS */}
                    {row.contact_phone && (
                        <Tooltip title="Test SMS yuborish">
                            <Button
                                size="small"
                                icon={<SendOutlined />}
                                onClick={() => sendTestSms(row.institution_id, row.institution_name)}
                                loading={actionLoading[`sms_${row.institution_id}`]}
                            />
                        </Tooltip>
                    )}
                </Space>
            ),
        },
    ];

    return (
        <div>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                <Title level={2} style={{ margin: 0 }}>
                    <CreditCardOutlined style={{ marginRight: 8 }} />
                   {t("ui.platformSubscriptions.obuna_hisob_kitob")}
                </Title>
                <Space>
                    <Button
                        icon={<ReloadOutlined />}
                        onClick={fetchData}
                        loading={loading}
                    >
                       {t("ui.platformSubscriptions.yangilash")}
                    </Button>
                    {unsubscribedInstitutions.length > 0 && (
                        <Button
                            type="primary"
                            icon={<DollarOutlined />}
                            onClick={() => setSubscribeModal({ open: true, institution: null })}
                        >
                           {t("ui.platformSubscriptions.obuna_tayinlash")}
                        </Button>
                    )}
                </Space>
            </div>

            {/* Summary stats */}
            <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
                <Col xs={24} sm={8}>
                    <Card style={{ borderRadius: 12, textAlign: 'center' }}>
                        <Statistic
                            title={t("ui.platformSubscriptions.faol_obunalar")}
                            value={activeCount}
                            styles={{ content: { color: '#52c41a', fontWeight: 700 } }}
                            prefix={<CheckCircleOutlined />}
                        />
                    </Card>
                </Col>
                <Col xs={24} sm={8}>
                    <Card style={{ borderRadius: 12, textAlign: 'center' }}>
                        <Statistic
                            title={t("ui.platformSubscriptions.bloklangan")}
                            value={blockedCount}
                            styles={{ content: { color: blockedCount > 0 ? '#ff4d4f' : '#52c41a', fontWeight: 700 } }}
                            prefix={<StopOutlined />}
                        />
                    </Card>
                </Col>
                <Col xs={24} sm={8}>
                    <Card style={{ borderRadius: 12, textAlign: 'center' }}>
                        <Statistic
                            title={t("ui.platformSubscriptions.oylik_daromad")}
                            value={parseInt(monthlyIncome).toLocaleString('uz')}
                            suffix={t("ui.common.som")}
                            styles={{ content: { color: '#4F46E5', fontWeight: 700 } }}
                            prefix={<DollarOutlined />}
                        />
                    </Card>
                </Col>
            </Row>

            {/* Info box */}
            <Alert
                title={t("ui.platformSubscriptions.avtomatik_ishlash_tartibi")}
                description={
                    <ul style={{ margin: 0, paddingLeft: 20 }}>
                        <li>{t("ui.platformSubscriptions.har_kuni")} <strong>09:00</strong> {t("ui.platformSubscriptions.da_scheduler_ishlaydi")}</li>
                        <li>{t("ui.platformSubscriptions.tolov_sanasidan")} <strong>{t("ui.platformSubscriptions.1_kun_oldin")}</strong> {t("ui.platformSubscriptions.muassasaga_sms_eslatma_yuboriladi")}</li>
                        <li>{t("ui.platformSubscriptions.muddati_otib_tolov_qabul_qilinmasa")} <strong>{t("ui.platformSubscriptions.avtomatik_bloklanadi")}</strong></li>
                    </ul>
                }
                type="info"
                showIcon
                icon={<BellOutlined />}
                style={{ marginBottom: 24, borderRadius: 12 }}
                closable
            />

            {/* Main table */}
            <Card style={{ borderRadius: 12 }}>
                <Table
                    dataSource={subscriptions}
                    columns={columns}
                    rowKey="institution_id"
                    loading={loading}
                    scroll={{ x: 1100 }}
                    rowClassName={(row) => !row.is_active ? 'blocked-row' : ''}
                    locale={{ emptyText: t("ui.platformSubscriptions.hali_obuna_tayinlanmagan_muassasalar_mavjud") }}
                    pagination={{ pageSize: 10, showSizeChanger: true }}
                />
            </Card>

            {/* Unsubscribed institutions quick-action */}
            {unsubscribedInstitutions.length > 0 && (
                <Card
                    title={t("ui.platformSubscriptions.obunasiz_muassasalar")}
                    style={{ borderRadius: 12, marginTop: 24 }}
                    styles={{ header: { color: '#faad14' } }}
                >
                    <Space wrap>
                        {unsubscribedInstitutions.map(inst => (
                            <Button
                                key={inst.id}
                                icon={<DollarOutlined />}
                                onClick={() => {
                                    setSubscribeModal({ open: true, institution: inst });
                                    form.setFieldValue('institution_id', inst.id);
                                }}
                            >
                                {inst.name}
                            </Button>
                        ))}
                    </Space>
                </Card>
            )}

            {/* Subscribe Modal */}
            <Modal
                title={
                    <Space>
                        <DollarOutlined />
                        {subscribeModal.institution
                            ? t("ui.platformSubscriptions.ga_obuna_tayinlash", { name: subscribeModal.institution.name })
                            : 'Obuna tayinlash'}
                    </Space>
                }
                open={subscribeModal.open}
                onCancel={() => { setSubscribeModal({ open: false, institution: null }); form.resetFields(); }}
                onOk={() => form.submit()}
                okText={t("ui.platformSubscriptions.tayinlash")}
                cancelText={t("ui.common.bekor_qilish")}
                width={500}
            >
                <Divider />
                <Form form={form} layout="vertical" onFinish={handleSubscribe}>
                    {!subscribeModal.institution && (
                        <Form.Item
                            name="institution_id"
                            label={t("ui.common.muassasa")}
                            rules={[{ required: true, message: t("ui.platformSubscriptions.muassasani_tanlang") }]}
                        >
                            <Select placeholder={t("ui.platformSubscriptions.muassasani_tanlang")} showSearch>
                                {unsubscribedInstitutions.map(i => (
                                    <Option key={i.id} value={i.id}>{i.name}</Option>
                                ))}
                            </Select>
                        </Form.Item>
                    )}
                    <Form.Item
                        name="plan"
                        label={t("ui.platformSubscriptions.obuna_rejasi")}
                        rules={[{ required: true, message: t("ui.platformSubscriptions.rejani_tanlang") }]}
                    >
                        <Select
                            placeholder={t("ui.platformSubscriptions.rejani_tanlang")}
                            onChange={(planId) => {
                                const p = plans.find(x => x.id === planId);
                                if (p) {
                                    form.setFieldsValue({ monthly_price: p.price });
                                }
                            }}
                        >
                            {plans.map(p => (
                                <Option key={p.id} value={p.id}>
                                    {p.name} ({p.price.toLocaleString('uz')} UZS)
                                </Option>
                            ))}
                        </Select>
                    </Form.Item>
                    <Form.Item
                        name="monthly_price"
                        label={t("ui.platformSubscriptions.oylik_tolov_miqdori_som")}
                        rules={[{ required: true, message: t("ui.platformSubscriptions.narxni_kiriting") }]}
                    >
                        <Space.Compact style={{ width: '100%' }}>
                            <InputNumber
                                style={{ flex: 1 }}
                                min={0}
                                step={10000}
                                formatter={v => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                            />
                            <div style={{ background: '#fafafa', border: '1px solid #d9d9d9', borderLeft: 0, padding: '0 11px', lineHeight: '30px', color: 'rgba(0, 0, 0, 0.45)' }}>{t("ui.common.som")}</div>
                        </Space.Compact>
                    </Form.Item>
                    <Form.Item
                        name="contact_phone"
                        label={<><PhoneOutlined /> {t("ui.platformSubscriptions.sms_uchun_telefon_raqam")}</>}
                        rules={[{ required: true, message: t("ui.platformSubscriptions.telefon_raqamni_kiriting") }]}
                        extra={t("ui.platformSubscriptions.sms_eslatmalar_ushbu_raqamga_yuboriladi")}
                    >
                        <Space.Compact style={{ width: '100%' }}>
                            <Input
                                disabled
                                style={{ width: 44, textAlign: 'center', background: '#f5f5f5', color: '#888' }}
                                value={<><PhoneOutlined /></>}
                            />
                            <Input placeholder="+998901234567" style={{ flex: 1 }} />
                        </Space.Compact>
                    </Form.Item>
                </Form>
            </Modal>

            <style>{`
                .blocked-row {
                    background: #fff1f0 !important;
                }
                .blocked-row:hover td {
                    background: #ffe7e6 !important;
                }
            `}</style>
        </div>
    );
};

export default PlatformSubscriptions;
