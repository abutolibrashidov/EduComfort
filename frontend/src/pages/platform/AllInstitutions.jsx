import React, { useState, useEffect } from 'react';
import {
    Table, Tag, Button, Space, message, Popconfirm,
    Modal, Form, Input, Select, InputNumber, Tooltip, Typography, Segmented
} from 'antd';
import {
    PlusOutlined, DeleteOutlined, EyeOutlined,
    EditOutlined, CheckOutlined, CloseOutlined
} from '@ant-design/icons';
import {
    getAllInstitutions, suspendInstitution, activateInstitution,
    deleteInstitution, createInstitution, updateInstitutionCredits
} from '../../services/platformService';
import axiosClient from '../../api/axiosClient';
import { useTranslation } from 'react-i18next';

const { Text } = Typography;
const { Option } = Select;
const typeOf = (inst) => inst.institution_type || 'CENTER';

const AllInstitutions = () => {
    const { t } = useTranslation();
    const [institutions, setInstitutions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [kind, setKind] = useState('SCHOOL');

    // Create institution modal
    const [createOpen, setCreateOpen] = useState(false);
    const [createLoading, setCreateLoading] = useState(false);
    const [form] = Form.useForm();

    // Inline credits editing
    const [editingCreditsId, setEditingCreditsId] = useState(null);
    const [creditsDraft, setCreditsDraft] = useState(0);
    const [creditsLoading, setCreditsLoading] = useState(false);

    const fetchInstitutions = async () => {
        setLoading(true);
        try {
            const data = await getAllInstitutions();
            setInstitutions(data);
        } catch {
            message.error(t("ui.allInstitutions.load_failed"));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchInstitutions(); }, []);

    // ---------- Handlers ----------

    const handleStatusChange = async (record) => {
        try {
            if (record.is_active) {
                await suspendInstitution(record.id);
                message.warning(t("ui.allInstitutions.suspended", { p1: record.name }));
            } else {
                await activateInstitution(record.id);
                message.success(t("ui.allInstitutions.activated", { p1: record.name }));
            }
            fetchInstitutions();
        } catch {
            message.error(t("ui.allInstitutions.action_failed"));
        }
    };

    const handleDelete = async (id) => {
        try {
            await deleteInstitution(id);
            message.success(t("ui.allInstitutions.deleted"));
            fetchInstitutions();
        } catch {
            message.error(t("ui.allInstitutions.delete_failed"));
        }
    };

    const handleImpersonate = async (adminId) => {
        if (!adminId) {
            message.warning(t("ui.allInstitutions.no_admin"));
            return;
        }
        try {
            const { data } = await axiosClient.post(`/auth/impersonate/${adminId}`);
            if (!localStorage.getItem('sp_platform_token')) {
                localStorage.setItem('sp_platform_token', localStorage.getItem('sp_token'));
                localStorage.setItem('sp_platform_user', localStorage.getItem('sp_user'));
            }
            localStorage.setItem('sp_token', data.access_token);
            if (data.user) localStorage.setItem('sp_user', JSON.stringify(data.user));
            message.success(t("ui.allInstitutions.entering_view"));
            window.location.href = '/admin';
        } catch {
            message.error(t("ui.allInstitutions.view_failed"));
        }
    };

    const handleCreate = async (values) => {
        setCreateLoading(true);
        try {
            await createInstitution(values);
            message.success(t("ui.allInstitutions.created", { p1: values.name }));
            form.resetFields();
            setCreateOpen(false);
            fetchInstitutions();
        } catch (err) {
            const detail = err?.response?.data?.detail || t("ui.allInstitutions.create_failed");
            message.error(detail);
        } finally {
            setCreateLoading(false);
        }
    };

    const startEditCredits = (record) => {
        setEditingCreditsId(record.id);
        setCreditsDraft(record.ai_credits_balance || 0);
    };

    const confirmCredits = async (record) => {
        setCreditsLoading(true);
        try {
            await updateInstitutionCredits(record.id, creditsDraft);
            message.success(t("ui.allInstitutions.credits_updated", { p1: record.name }));
            setEditingCreditsId(null);
            fetchInstitutions();
        } catch {
            message.error(t("ui.allInstitutions.credits_failed"));
        } finally {
            setCreditsLoading(false);
        }
    };

    // ---------- Table columns ----------

    const columns = [
        {
            title: t("ui.allInstitutions.institution_name"),
            dataIndex: 'name',
            key: 'name',
            render: name => <Text strong>{name}</Text>,
        },
        {
            title: t("ui.allInstitutions.subdomain"),
            dataIndex: 'subdomain',
            key: 'subdomain',
            render: v => <Text type="secondary">{v}</Text>,
        },
        {
            title: t("ui.allInstitutions.type"),
            dataIndex: 'institution_type',
            key: 'institution_type',
            render: type => {
                const color = type === 'SCHOOL' ? 'green' : 'blue';
                return <Tag color={color}>{type || 'CENTER'}</Tag>;
            },
        },
        {
            title: t("ui.allInstitutions.plan"),
            key: 'plan',
            // The billing plan once assigned, else the tier chosen at creation
            render: (_, record) => {
                const plan = record.plan || record.subscription_tier;
                const color = plan === 'enterprise' ? 'purple'
                    : plan === 'large' ? 'gold'
                        : plan === 'medium' ? 'blue'
                            : plan === 'small' ? 'green'
                                : 'default';
                return <Tag color={color}>{plan ? plan.toUpperCase() : 'BASIC'}</Tag>;
            },
        },
        {
            title: t("ui.allInstitutions.users"),
            dataIndex: 'user_count',
            key: 'user_count',
            render: v => v ?? '—',
        },
        {
            title: t("ui.allInstitutions.ai_credits"),
            key: 'ai_credits_balance',
            render: (_, record) => {
                if (editingCreditsId === record.id) {
                    return (
                        <Space size={4}>
                            <InputNumber
                                size="small"
                                min={0}
                                step={1}
                                value={creditsDraft}
                                onChange={v => setCreditsDraft(v)}
                                style={{ width: 80 }}
                            />
                            <Tooltip title={t("ui.allInstitutions.save")}>
                                <Button
                                    size="small"
                                    type="primary"
                                    icon={<CheckOutlined />}
                                    loading={creditsLoading}
                                    onClick={() => confirmCredits(record)}
                                />
                            </Tooltip>
                            <Tooltip title={t("ui.allInstitutions.cancel")}>
                                <Button
                                    size="small"
                                    icon={<CloseOutlined />}
                                    onClick={() => setEditingCreditsId(null)}
                                />
                            </Tooltip>
                        </Space>
                    );
                }
                const balance = record.ai_credits_balance || 0;
                return (
                    <Space size={4}>
                        <Tag color={balance > 5 ? 'green' : balance > 0 ? 'orange' : 'red'}>
                            ${parseFloat(balance).toFixed(2)}
                        </Tag>
                        <Tooltip title={t("ui.allInstitutions.edit_credits")}>
                            <Button
                                size="small"
                                icon={<EditOutlined />}
                                type="text"
                                onClick={() => startEditCredits(record)}
                            />
                        </Tooltip>
                    </Space>
                );
            },
        },
        {
            title: t("ui.allInstitutions.status"),
            dataIndex: 'is_active',
            key: 'is_active',
            render: isActive => (
                <Tag color={isActive ? 'green' : 'red'}>
                    {isActive ? 'ACTIVE' : 'SUSPENDED'}
                </Tag>
            ),
        },
        {
            title: t("ui.allInstitutions.actions"),
            key: 'action',
            render: (_, record) => (
                <Space size="small" wrap>
                    <Button
                        size="small"
                        icon={<EyeOutlined />}
                        onClick={() => handleImpersonate(record.admin_id)}
                        disabled={!record.is_active}
                    >
                        View
                    </Button>
                    <Button
                        size="small"
                        type={record.is_active ? 'default' : 'primary'}
                        danger={record.is_active}
                        onClick={() => handleStatusChange(record)}
                    >
                        {record.is_active ? 'Suspend' : 'Activate'}
                    </Button>
                    <Popconfirm
                        title={t("ui.allInstitutions.delete_confirm")}
                        onConfirm={() => handleDelete(record.id)}
                        okText={t("ui.allInstitutions.yes_delete")}
                        cancelText={t("ui.allInstitutions.cancel")}
                        okButtonProps={{ danger: true }}
                    >
                        <Button size="small" type="primary" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <div>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                <h2 style={{ margin: 0 }}>{t("ui.allInstitutions.title")}</h2>
                <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => setCreateOpen(true)}
                >
                    New Institution
                </Button>
            </div>

            {/* Schools and learning centers are listed separately */}
            <Segmented
                value={kind}
                onChange={setKind}
                style={{ marginBottom: 16, maxWidth: '100%', overflowX: 'auto' }}
                options={['SCHOOL', 'CENTER'].map(k => ({
                    value: k,
                    label: `${t(`pub.panel.platform.split.${k === 'SCHOOL' ? 'schools' : 'centers'}`)} (${institutions.filter(i => typeOf(i) === k).length})`,
                }))}
            />

            {/* Table */}
            <Table
                columns={columns}
                dataSource={institutions.filter(i => typeOf(i) === kind)}
                rowKey="id"
                loading={loading}
                scroll={{ x: 900 }}
                pagination={{ pageSize: 10 }}
            />

            {/* Create Institution Modal */}
            <Modal
                title={t("ui.allInstitutions.create_title")}
                open={createOpen}
                onCancel={() => { setCreateOpen(false); form.resetFields(); }}
                onOk={() => form.submit()}
                okText={t("ui.allInstitutions.create")}
                confirmLoading={createLoading}
                width={560}
            >
                <Form
                    form={form}
                    layout="vertical"
                    onFinish={handleCreate}
                    initialValues={{ subscription_plan: 'basic', ai_credits: 0, institution_type: 'CENTER' }}
                >
                    <Form.Item
                        label={t("ui.allInstitutions.institution_name")}
                        name="name"
                        rules={[{ required: true, message: 'Please enter institution name' }]}
                    >
                        <Input placeholder={t("ui.allInstitutions.name_ph")} />
                    </Form.Item>

                    <Form.Item
                        label={t("ui.allInstitutions.subdomain")}
                        name="subdomain"
                        rules={[
                            { required: true, message: 'Please enter subdomain' },
                            { pattern: /^[a-z0-9-]+$/, message: 'Only lowercase letters, digits, and hyphens' }
                        ]}
                    >
                        <Space.Compact style={{ width: '100%' }}>
                            <Input
                                disabled
                                style={{ width: 60, color: '#888', background: '#f5f5f5', textAlign: 'center' }}
                                value="app/"
                            />
                            <Input placeholder={t("ui.allInstitutions.subdomain_ph")} style={{ flex: 1 }} />
                        </Space.Compact>
                    </Form.Item>

                    <Form.Item label={t("ui.allInstitutions.institution_type")} name="institution_type">
                        <Select>
                            <Option value="CENTER">{t("ui.allInstitutions.type_center")}</Option>
                            <Option value="SCHOOL">{t("ui.allInstitutions.type_school")}</Option>
                        </Select>
                    </Form.Item>

                    <Form.Item label={t("ui.allInstitutions.subscription_plan")} name="subscription_plan">
                        <Select>
                            <Option value="basic">Basic (Free)</Option>
                            <Option value="small">{t("ui.allInstitutions.plan_small")}</Option>
                            <Option value="medium">{t("ui.allInstitutions.plan_medium")}</Option>
                            <Option value="large">{t("ui.allInstitutions.plan_large")}</Option>
                            <Option value="enterprise">{t("ui.allInstitutions.plan_enterprise")}</Option>
                        </Select>
                    </Form.Item>

                    <Form.Item label={t("ui.allInstitutions.initial_credits")} name="ai_credits">
                        <InputNumber min={0} style={{ width: '100%' }} />
                    </Form.Item>

                    <div style={{ borderTop: '1px solid #f0f0f0', paddingTop: 16, marginBottom: 0 }}>
                        <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                           {t("ui.allInstitutions.first_admin_super_admin")}
                        </Text>
                    </div>

                    <Form.Item
                        label={t("ui.allInstitutions.admin_first_name")}
                        name="admin_first_name"
                        rules={[{ required: true, message: 'Required' }]}
                    >
                        <Input placeholder={t("ui.allInstitutions.first_name_ph")} />
                    </Form.Item>

                    <Form.Item label={t("ui.allInstitutions.admin_last_name")} name="admin_last_name">
                        <Input placeholder={t("ui.allInstitutions.last_name_ph")} />
                    </Form.Item>

                    <Form.Item
                        label={t("ui.allInstitutions.admin_phone")}
                        name="admin_phone"
                        rules={[{ required: true, message: 'Phone number is required for login' }]}
                    >
                        <Input placeholder="+998901234567" />
                    </Form.Item>

                    <Form.Item
                        label={t("ui.allInstitutions.admin_password")}
                        name="admin_password"
                        rules={[
                            { required: true, message: 'Please set a password' },
                            { min: 6, message: 'At least 6 characters' }
                        ]}
                    >
                        <Input.Password placeholder="Minimum 6 characters" />
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
};

export default AllInstitutions;
