import React, { useState, useEffect } from 'react';
import {
    Table, Tag, Button, Space, message,
    Modal, Form, Input, Select, InputNumber, Tooltip, Typography
} from 'antd';
import {
    PlusOutlined, DeleteOutlined, EyeOutlined,
    EditOutlined, CheckOutlined, CloseOutlined, SearchOutlined, ExclamationCircleFilled,
    PauseCircleOutlined, PlayCircleOutlined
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

// Schools and learning centers each have their own page (kind = 'SCHOOL' | 'CENTER')
const AllInstitutions = ({ kind = 'CENTER' }) => {
    const { t } = useTranslation();
    const p = (key, opts) => t(`pub.panel.platform.${key}`, opts);
    const [institutions, setInstitutions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [modal, modalHolder] = Modal.useModal();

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

    // A modal asks first; "Yes" removes the institution and all its data on the server
    const handleDelete = (record) => {
        modal.confirm({
            title: t("ui.allInstitutions.delete_confirm"),
            icon: <ExclamationCircleFilled style={{ color: '#E5484D' }} />,
            content: (
                <>
                    <p style={{ margin: '4px 0 8px' }}><Text strong>{record.name}</Text></p>
                    <Text type="secondary">{t("ui.allInstitutions.delete_desc", { count: record.user_count || 0 })}</Text>
                </>
            ),
            okText: t("ui.allInstitutions.yes_delete"),
            cancelText: t("ui.allInstitutions.cancel"),
            okButtonProps: { danger: true },
            centered: true,
            onOk: async () => {
                try {
                    await deleteInstitution(record.id);
                    setInstitutions(prev => prev.filter(i => i.id !== record.id));
                    message.success(t("ui.allInstitutions.deleted"));
                } catch (err) {
                    message.error(err?.response?.data?.detail || t("ui.allInstitutions.delete_failed"));
                    throw err; // keeps the modal open so it can be tried again
                }
            },
        });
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

    const ofKind = institutions.filter(i => typeOf(i) === kind);
    const query = search.trim().toLowerCase();
    const shown = query
        ? ofKind.filter(i => [i.name, i.subdomain].some(v => (v || '').toLowerCase().includes(query)))
        : ofKind;

    // ---------- Table columns ----------

    const columns = [
        {
            title: t("ui.allInstitutions.institution_name"),
            dataIndex: 'name',
            key: 'name',
            sorter: (a, b) => (a.name || '').localeCompare(b.name || ''),
            render: name => <Text strong>{name}</Text>,
        },
        {
            title: t("ui.allInstitutions.subdomain"),
            dataIndex: 'subdomain',
            key: 'subdomain',
            responsive: ['xl'],
            render: v => <Text type="secondary">{v}</Text>,
        },
        {
            title: t("ui.allInstitutions.plan"),
            key: 'plan',
            responsive: ['lg'],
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
            title: p('split.students'),
            dataIndex: 'student_count',
            key: 'student_count',
            sorter: (a, b) => (a.student_count || 0) - (b.student_count || 0),
            render: v => v ?? '—',
        },
        {
            title: t("ui.allInstitutions.users"),
            dataIndex: 'user_count',
            key: 'user_count',
            sorter: (a, b) => (a.user_count || 0) - (b.user_count || 0),
            render: v => v ?? '—',
        },
        {
            title: t("ui.allInstitutions.ai_credits"),
            key: 'ai_credits_balance',
            responsive: ['lg'],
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
                // Icon buttons with tooltips keep the row narrow enough to stay a table on laptops
                <Space size={6}>
                    <Tooltip title={t("ui.allInstitutions.view")}>
                        <Button size="small" icon={<EyeOutlined />} aria-label={t("ui.allInstitutions.view")}
                            onClick={() => handleImpersonate(record.admin_id)} disabled={!record.is_active} />
                    </Tooltip>
                    <Tooltip title={record.is_active ? t("ui.allInstitutions.suspend") : t("ui.allInstitutions.activate")}>
                        <Button size="small" danger={record.is_active}
                            icon={record.is_active ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                            aria-label={record.is_active ? t("ui.allInstitutions.suspend") : t("ui.allInstitutions.activate")}
                            onClick={() => handleStatusChange(record)} />
                    </Tooltip>
                    <Tooltip title={t("ui.allInstitutions.yes_delete")}>
                        <Button size="small" type="primary" danger icon={<DeleteOutlined />}
                            aria-label={t("ui.allInstitutions.yes_delete")} onClick={() => handleDelete(record)} />
                    </Tooltip>
                </Space>
            ),
        },
    ];

    return (
        <div>
            {modalHolder}
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
                <h2 style={{ margin: 0 }}>{p(`split.${kind === 'SCHOOL' ? 'schools' : 'centers'}`)} ({ofKind.length})</h2>
                <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => setCreateOpen(true)}
                >
                    {p(kind === 'SCHOOL' ? 'newSchool' : 'newCenter')}
                </Button>
            </div>

            <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder={p('searchInstitutions')}
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{ marginBottom: 16, maxWidth: 420 }}
            />

            {/* Table */}
            <Table
                columns={columns}
                dataSource={shown}
                rowKey="id"
                loading={loading}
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
                    initialValues={{ subscription_plan: 'basic', ai_credits: 0, institution_type: kind }}
                >
                    <Form.Item
                        label={t("ui.allInstitutions.institution_name")}
                        name="name"
                        rules={[{ required: true, message: 'Please enter institution name' }]}
                    >
                        <Input placeholder={t("ui.allInstitutions.name_ph")} />
                    </Form.Item>

                    {/* the form field is the inner Input; "app/" is only a fixed prefix in front of it */}
                    <Form.Item label={t("ui.allInstitutions.subdomain")} required>
                        <Space.Compact block>
                            <Space.Addon>app/</Space.Addon>
                            <Form.Item
                                name="subdomain"
                                noStyle
                                rules={[
                                    { required: true, message: 'Please enter subdomain' },
                                    { pattern: /^[a-z0-9-]+$/, message: 'Only lowercase letters, digits, and hyphens' }
                                ]}
                            >
                                <Input placeholder={t("ui.allInstitutions.subdomain_ph")} />
                            </Form.Item>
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
