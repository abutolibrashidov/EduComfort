/**
 * SinfPayments.jsx — School Class Payment Management
 *
 * Shows all students in a class with their monthly payment obligations.
 * Color-coded: RED = overdue, YELLOW = pending, GREEN = paid
 * Admin can mark a fee as paid and record the payment amount.
 */
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    Table, Button, Space, Tag, Modal, Form, InputNumber,
    message, Card, Row, Col, Typography, Avatar,
    Select, DatePicker, Badge, Alert, Tooltip,
} from 'antd';
import { AnimatedStatistic as Statistic } from '../../components/panel/CountUp';
import {
    ArrowLeftOutlined, CheckCircleOutlined, ExclamationCircleOutlined,
    ClockCircleOutlined, DollarOutlined, WarningOutlined,
} from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { AdminPage, B, Pill } from '../../components/AdminPage';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';

const { Title, Text } = Typography;
const { Option } = Select;

const MONTH_NAMES = [
    '', "Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun",
    "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"
];

function FeeStatusBadge({ status, dueDate }) {
    const { t } = useTranslation();
    const today = dayjs();
    const due = dueDate ? dayjs(dueDate) : null;
    const isOverdue = status === 'pending' && due && today.isAfter(due);

    if (status === 'paid') return <Tag color="success" icon={<CheckCircleOutlined />}>{t("ui.sinfPayments.tolangan")}</Tag>;
    if (isOverdue || status === 'overdue') return <Tag color="error" icon={<WarningOutlined />}>{t("ui.common.muddati_otgan")}</Tag>;
    return <Tag color="warning" icon={<ClockCircleOutlined />}>{t("ui.common.kutilmoqda")}</Tag>;
}

export default function SinfPayments() {
    const { t } = useTranslation();
    const { groupId } = useParams();
    const navigate = useNavigate();

    const [group, setGroup] = useState(null);
    const [fees, setFees] = useState([]);
    const [loading, setLoading] = useState(false);
    const [payModal, setPayModal] = useState(false);
    const [selectedFee, setSelectedFee] = useState(null);
    const [filterStatus, setFilterStatus] = useState('all');
    const [filterMonth, setFilterMonth] = useState(null);
    const [payForm] = Form.useForm();

    useEffect(() => {
        if (groupId) {
            fetchGroup();
            fetchFees();
        }
    }, [groupId]);

    const fetchGroup = async () => {
        try {
            // The route's id is a school class (sinf), not a learning-center group
            const { data } = await axiosClient.get(`/school_classes/${groupId}`);
            setGroup(data);
        } catch { }
    };

    const fetchFees = async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get(`/school_classes/${groupId}/fees`);
            setFees(data);
        } catch (e) {
            message.error(t("ui.sinfPayments.tolovlar_yuklanmadi"));
        } finally {
            setLoading(false);
        }
    };

    const handlePay = async (values) => {
        try {
            await axiosClient.post(`/admin/monthly-fees/${selectedFee.id}/pay`, {
                amount: values.amount,
                payment_method: values.payment_method,
                notes: values.notes,
            });
            message.success(t("ui.sinfPayments.tolov_muvaffaqiyatli_qayd_etildi"));
            setPayModal(false);
            payForm.resetFields();
            fetchFees();
        } catch (e) {
            message.error(e.response?.data?.detail || t("ui.common.xato_yuz_berdi"));
        }
    };

    const handleMarkOverdue = async (feeId) => {
        try {
            await axiosClient.patch(`/admin/monthly-fees/${feeId}`, { status: 'overdue' });
            message.warning(t("ui.sinfPayments.muddati_otgan_deb_belgilandi"));
            fetchFees();
        } catch { }
    };

    // Derived stats
    const today = dayjs();
    const totalOwed = fees.filter(f => f.status !== 'paid').reduce((s, f) => s + (f.amount || 0), 0);
    const totalPaid = fees.filter(f => f.status === 'paid').reduce((s, f) => s + (f.amount || 0), 0);
    const overdueCount = fees.filter(f => {
        if (f.status === 'paid') return false;
        return f.status === 'overdue' || (f.due_date && today.isAfter(dayjs(f.due_date)));
    }).length;

    // Filter
    let filtered = [...fees];
    if (filterStatus !== 'all') {
        filtered = filtered.filter(f => {
            if (filterStatus === 'overdue') {
                return f.status === 'overdue' || (f.status === 'pending' && f.due_date && today.isAfter(dayjs(f.due_date)));
            }
            return f.status === filterStatus;
        });
    }
    if (filterMonth) {
        filtered = filtered.filter(f => f.month === filterMonth);
    }

    // Group by student for the table
    const byStudent = {};
    filtered.forEach(fee => {
        const sid = fee.student_id;
        if (!byStudent[sid]) {
            byStudent[sid] = { student: fee.student, fees: [] };
        }
        byStudent[sid].fees.push(fee);
    });

    const tableData = Object.values(byStudent).map((entry, idx) => ({
        key: idx,
        student: entry.student,
        studentId: entry.student?.id,
        fees: entry.fees.sort((a, b) => (a.year * 100 + a.month) - (b.year * 100 + b.month)),
        totalDebt: entry.fees.filter(f => f.status !== 'paid').reduce((s, f) => s + (f.amount || 0), 0),
        paidCount: entry.fees.filter(f => f.status === 'paid').length,
        totalFees: entry.fees.length,
    }));

    const columns = [
        {
            title: t("ui.common.oquvchi"),
            key: 'student',
            width: 180,
            fixed: 'left',
            render: (_, r) => (
                <Space>
                    <Avatar style={{ background: '#4F46E5', fontSize: 13 }}>
                        {r.student?.first_name?.[0]}
                    </Avatar>
                    <div>
                        <div style={{ fontWeight: 600 }}>{r.student?.first_name} {r.student?.last_name}</div>
                        <Text type="secondary" style={{ fontSize: 12 }}>{r.student?.phone_number}</Text>
                    </div>
                </Space>
            ),
        },
        {
            title: t("ui.sinfPayments.tolov_kuni"),
            key: 'payment_day',
            width: 110,
            render: (_, r) => {
                const firstFee = r.fees[0];
                // School fees have no fixed day unless one was set: show a dash, not "Har oyning —-kuni"
                if (!firstFee?.due_date) return <Text type="secondary">—</Text>;
                const dueDay = dayjs(firstFee.due_date).date();
                return (
                    <Tooltip title={t("ui.sinfPayments.har_oyning_shu_kunida_tolashi")}>
                        <Tag color="blue">Har oyning {dueDay}{t("ui.sinfPayments.kuni")}</Tag>
                    </Tooltip>
                );
            },
        },
        {
            title: t("ui.sinfPayments.oylik_holat"),
            key: 'months',
            render: (_, r) => (
                <Space size={4} wrap>
                    {r.fees.map(fee => {
                        const isOverdue = fee.status !== 'paid' && fee.due_date && today.isAfter(dayjs(fee.due_date));
                        const bg = fee.status === 'paid' ? '#d1fae5' : isOverdue ? '#fee2e2' : '#fef3c7';
                        const color = fee.status === 'paid' ? '#065f46' : isOverdue ? '#991b1b' : '#92400e';
                        return (
                            <Tooltip
                                key={fee.id}
                                title={
                                    fee.status === 'paid'
                                        ? t("ui.sinfPayments.tolangan_2", { v0: MONTH_NAMES[fee.month] })
                                        : isOverdue
                                            ? t("ui.sinfPayments.muddati_otgan_2", { v0: MONTH_NAMES[fee.month] })
                                            : t("ui.sinfPayments.kutilmoqda_2", { v0: MONTH_NAMES[fee.month] })
                                }
                            >
                                <Pill
                                    bg={bg}
                                    color={color}
                                    style={{ cursor: fee.status !== 'paid' ? 'pointer' : 'default', fontSize: 11 }}
                                    onClick={() => {
                                        if (fee.status !== 'paid') {
                                            setSelectedFee(fee);
                                            payForm.setFieldsValue({ amount: fee.amount });
                                            setPayModal(true);
                                        }
                                    }}
                                >
                                    {MONTH_NAMES[fee.month]}
                                </Pill>
                            </Tooltip>
                        );
                    })}
                </Space>
            ),
        },
        {
            title: t("ui.common.tolovlar"),
            key: 'progress',
            width: 120,
            render: (_, r) => (
                <div>
                    <Text style={{ fontSize: 13 }}>
                        {r.paidCount}/{r.totalFees} {t("ui.sinfPayments.oy")}
                    </Text>
                    <div style={{ fontSize: 11, color: r.totalDebt > 0 ? '#dc2626' : '#065f46' }}>
                        {r.totalDebt > 0 ? t("ui.sinfPayments.qarz_som", { v0: r.totalDebt.toLocaleString() }) : t("ui.sinfPayments.hamma_tolangan")}
                    </div>
                </div>
            ),
        },
        {
            title: t("ui.sinfPayments.amal"),
            key: 'action',
            width: 110,
            render: (_, r) => {
                const nextUnpaid = r.fees.find(f => f.status !== 'paid');
                if (!nextUnpaid) return <Tag color="success">{t("ui.sinfPayments.toza")}</Tag>;
                return (
                    <Button
                        size="small"
                        type="primary"
                        icon={<DollarOutlined />}
                        onClick={() => {
                            setSelectedFee(nextUnpaid);
                            payForm.setFieldsValue({ amount: nextUnpaid.amount });
                            setPayModal(true);
                        }}
                    >
                       {t("ui.sinfPayments.tolash")}
                    </Button>
                );
            },
        },
    ];

    return (
        <AdminPage
            title={t("ui.sinfPayments.tolovlar_2", { v0: group?.name || t("ui.common.sinf") })}
            subtitle={t("ui.sinfPayments.oquvchilarning_oylik_tolov_holati_va")}
            extra={
                <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/admin/sinflar')}>
                   {t("ui.sinfPayments.sinflarga_qaytish")}
                </Button>
            }
        >
            {/* Debt warning */}
            {overdueCount > 0 && (
                <Alert
                    type="error"
                    icon={<ExclamationCircleOutlined />}
                    showIcon
                    message={t("ui.sinfPayments.ta_oquvchining_tolov_muddati_otib", { overdueCount })}
                    style={{ marginBottom: 16, borderRadius: 10 }}
                    action={
                        <Button size="small" danger onClick={() => setFilterStatus('overdue')}>
                           {t("ui.common.korish")}
                        </Button>
                    }
                />
            )}

            {/* Stats */}
            <Row gutter={16} style={{ marginBottom: 16 }}>
                <Col xs={24} sm={8}>
                    <Card style={{ borderRadius: 12 }}>
                        <Statistic
                            title={t("ui.sinfPayments.jami_tolangan")}
                            value={totalPaid.toLocaleString()}
                            suffix={t("ui.common.som")}
                            styles={{ content: { color: '#16a34a', fontSize: 22 } }}
                        />
                    </Card>
                </Col>
                <Col xs={24} sm={8}>
                    <Card style={{ borderRadius: 12 }}>
                        <Statistic
                            title={t("ui.sinfPayments.jami_qarz")}
                            value={totalOwed.toLocaleString()}
                            suffix={t("ui.common.som")}
                            styles={{ content: { color: '#dc2626', fontSize: 22 } }}
                        />
                    </Card>
                </Col>
                <Col xs={24} sm={8}>
                    <Card style={{ borderRadius: 12 }}>
                        <Statistic
                            title={t("ui.common.muddati_otgan")}
                            value={overdueCount}
                            suffix={t("ui.common.ta_oquvchi")}
                            styles={{ content: { color: overdueCount > 0 ? '#dc2626' : '#16a34a', fontSize: 22 } }}
                        />
                    </Card>
                </Col>
            </Row>

            {/* Filters */}
            <Card style={{ marginBottom: 14, borderRadius: 12, border: `1px solid ${B.border}` }}>
                <Space>
                    <Select value={filterStatus} onChange={setFilterStatus} style={{ width: 160 }}>
                        <Option value="all">{t("ui.sinfPayments.barchasi")}</Option>
                        <Option value="pending">{t("ui.common.kutilmoqda")}</Option>
                        <Option value="paid">{t("ui.sinfPayments.tolangan")}</Option>
                        <Option value="overdue">{t("ui.common.muddati_otgan")}</Option>
                    </Select>
                    <Select
                        placeholder={t("ui.sinfPayments.oy_boyicha")}
                        allowClear
                        style={{ width: 130 }}
                        onChange={setFilterMonth}
                    >
                        {MONTH_NAMES.slice(1).map((name, i) => (
                            <Option key={i + 1} value={i + 1}>{name}</Option>
                        ))}
                    </Select>
                    <Button onClick={() => { setFilterStatus('all'); setFilterMonth(null); }}>
                       {t("ui.sinfPayments.tozalash")}
                    </Button>
                </Space>
            </Card>

            {/* Main table */}
            <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
                <Table
                    columns={columns}
                    dataSource={tableData}
                    rowKey="key"
                    loading={loading}
                    scroll={{ x: 800 }}
                    locale={{ emptyText: t("ui.sinfPayments.bu_sinfda_tolov_malumotlari_yoq") }}
                    pagination={{ pageSize: 20 }}
                    rowClassName={(r) => r.totalDebt > 0 ? 'debt-row' : ''}
                />
            </Card>

            {/* Pay Modal */}
            <Modal
                title={
                    selectedFee
                        ? t("ui.sinfPayments.tolovni_qayd_etish", { v0: MONTH_NAMES[selectedFee?.month], v1: selectedFee?.year })
                        : t("ui.sinfPayments.tolovni_qayd_etish_2")
                }
                open={payModal}
                onCancel={() => { setPayModal(false); payForm.resetFields(); }}
                onOk={() => payForm.submit()}
                okText={t("ui.sinfPayments.tolovni_tasdiqlash")}
                cancelText={t("ui.common.bekor_qilish")}
                width={460}
            >
                {selectedFee && (
                    <Alert
                        type="info"
                        showIcon
                        message={t("ui.sinfPayments.oquvchi_2", { v0: selectedFee.student?.first_name, v1: selectedFee.student?.last_name })}
                        description={t("ui.sinfPayments.oy_uchun_tolov", { v0: MONTH_NAMES[selectedFee.month], year: selectedFee.year })}
                        style={{ marginBottom: 16 }}
                    />
                )}
                <Form form={payForm} layout="vertical" onFinish={handlePay}>
                    <Form.Item
                        name="amount"
                        label={t("ui.sinfPayments.tolov_summasi_som")}
                        rules={[{ required: true, message: t("ui.sinfPayments.summa_kiriting") }]}
                    >
                        <InputNumber
                            min={0}
                            style={{ width: '100%' }}
                            formatter={v => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                            parser={v => v.replace(/,/g, '')}
                            size="large"
                        />
                    </Form.Item>
                    <Form.Item
                        name="payment_method"
                        label={t("ui.common.tolov_usuli")}
                        initialValue="cash"
                    >
                        <Select>
                            <Option value="cash">{t("ui.sinfPayments.naqd_pul")}</Option>
                            <Option value="card">{t("ui.common.karta")}</Option>
                            <Option value="transfer">{t("ui.common.bank_otkazma")}</Option>
                            <Option value="online">{t("ui.sinfPayments.online")}</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item name="notes" label={t("ui.common.izoh_ixtiyoriy")}>
                        <input
                            style={{
                                width: '100%', padding: '6px 12px',
                                border: '1px solid #d9d9d9', borderRadius: 6,
                            }}
                            placeholder={t("ui.sinfPayments.masalan_mart_oyining_tolovi")}
                        />
                    </Form.Item>
                </Form>
            </Modal>
        </AdminPage>
    );
}
