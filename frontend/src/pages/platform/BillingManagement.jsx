import React, { useState, useEffect } from 'react';
import { Card, Table, Tag, Button, Modal, Select, message, Tabs } from 'antd';
import { DollarOutlined, GoldOutlined, CalendarOutlined } from '@ant-design/icons';
import { getPlans, getSubscriptions, assignSubscription } from '../../services/platformService';
import { getAllInstitutions } from '../../services/platformService';

import { getGlobalUsageReport, addCredits } from '../../services/aiBillingService';
import { Input, InputNumber, Form } from 'antd';

import { useTranslation } from 'react-i18next';
const { Option } = Select;

const BillingManagement = () => {
    const { t } = useTranslation();
    const [plans, setPlans] = useState([]);
    const [subscriptions, setSubscriptions] = useState([]);
    const [institutions, setInstitutions] = useState([]);
    const [aiUsageStats, setAiUsageStats] = useState([]);

    const [loading, setLoading] = useState(true);

    // Plan Modal
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [selectedInstitution, setSelectedInstitution] = useState(null);
    const [selectedPlan, setSelectedPlan] = useState('');

    // Credit Modal
    const [isCreditModalVisible, setIsCreditModalVisible] = useState(false);
    const [creditForm] = Form.useForm();

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        try {
            setLoading(true);
            const [plansData, subsData, instData, aiData] = await Promise.all([
                getPlans(),
                getSubscriptions(),
                getAllInstitutions(),
                getGlobalUsageReport()
            ]);
            setPlans(plansData);
            setSubscriptions(subsData);
            setInstitutions(instData);
            setAiUsageStats(aiData);
        } catch (error) {
            message.error(t("ui.billingManagement.load_failed"));
        } finally {
            setLoading(false);
        }
    };

    const handleAssignPlan = (record) => {
        setSelectedInstitution(record);
        setSelectedPlan(record.plan || '');
        setIsModalVisible(true);
    };

    const handleOk = async () => {
        if (!selectedPlan) return;
        try {
            // The new plan's list price; the SMS contact stays the one already on file
            const plan = plans.find(p => p.id === selectedPlan);
            await assignSubscription(selectedInstitution.institution_id, {
                plan: selectedPlan,
                monthly_price: plan ? plan.price : 0,
                contact_phone: selectedInstitution.contact_phone || '',
            });
            message.success(t("ui.billingManagement.plan_assigned"));
            setIsModalVisible(false);
            fetchData(); // Refresh
        } catch (error) {
            message.error(error.response?.data?.detail || t("ui.billingManagement.plan_failed"));
        }
    };

    // Credit Management
    const handleAddCredits = (institutionId) => {
        setSelectedInstitution(institutionId);
        creditForm.resetFields();
        setIsCreditModalVisible(true);
    };

    const handleSubmitCredits = async () => {
        try {
            const values = await creditForm.validateFields();
            await addCredits(selectedInstitution, values.amount, values.note);
            message.success(t("ui.billingManagement.credits_added"));
            setIsCreditModalVisible(false);
            fetchData();
        } catch (error) {
            message.error(t("ui.billingManagement.credits_failed"));
        }
    };

    // Merge subscription data with institutions for a unified view
    const tableData = subscriptions.map(sub => {
        const planDetails = plans.find(p => p.id === sub.plan.toLowerCase());
        return {
            ...sub,
            price: sub.monthly_price ?? (planDetails ? planDetails.price : 0)
        };
    });

    const columns = [
        // ... (existing columns same as before)
        {
            title: t("ui.billingManagement.institution"),
            dataIndex: 'institution_name',
            key: 'institution_name',
        },
        {
            title: t("ui.billingManagement.current_plan"),
            dataIndex: 'plan',
            key: 'plan',
            render: plan => {
                if (!plan) return <Tag>N/A</Tag>;
                let color = 'default';
                let icon = '';
                const p = plan.toLowerCase();
                if (p === 'enterprise') { color = '#fa8c16'; icon = '🏢'; }
                if (p === 'large') { color = '#722ed1'; icon = '🌳'; }
                if (p === 'medium') { color = '#4F46E5'; icon = '🌿'; }
                if (p === 'small') { color = '#52c41a'; icon = '🌱'; }
                return <Tag color={color}>{icon} {plan.toUpperCase()}</Tag>;
            }
        },
        {
            title: t("ui.billingManagement.status"),
            dataIndex: 'status',
            key: 'status',
            render: status => <Tag color={status === 'active' ? 'success' : 'error'}>{status.toUpperCase()}</Tag>
        },
        {
            title: t("ui.billingManagement.next_billing"),
            dataIndex: 'next_billing_date',
            key: 'next_billing_date',
            render: date => date ? new Date(date).toLocaleDateString() : 'N/A'
        },
        {
            title: t("ui.billingManagement.price"),
            dataIndex: 'price',
            key: 'price',
            render: price => `$${price}/mo`
        },
        {
            title: t("ui.billingManagement.action"),
            key: 'action',
            render: (_, record) => (
                <Button type="link" onClick={() => handleAssignPlan(record)}>{t("ui.billingManagement.change_plan")}</Button>
            )
        }
    ];

    const plansColumns = [
        { title: t("ui.billingManagement.plan_name"), dataIndex: 'name', key: 'name', render: text => <b>{text}</b> },
        { title: t("ui.billingManagement.price"), dataIndex: 'price', key: 'price', render: price => `$${price}/mo` },
        {
            title: t("ui.billingManagement.features"),
            dataIndex: 'features',
            key: 'features',
            render: features => features.map(f => <Tag key={f}>{f}</Tag>)
        }
    ];

    const aiCreditColumns = [
        { title: t("ui.billingManagement.institution"), dataIndex: 'institution_name', key: 'name' },
        {
            title: t("ui.billingManagement.current_balance"),
            dataIndex: 'current_balance',
            key: 'balance',
            render: (val) => <b style={{ color: val > 5 ? 'green' : 'red' }}>${val?.toFixed(2)}</b>
        },
        {
            title: t("ui.billingManagement.total_spent"),
            dataIndex: 'total_spent',
            key: 'spent',
            render: (val) => `$${val?.toFixed(2)}`
        },
        { title: t("ui.billingManagement.total_jobs"), dataIndex: 'total_jobs', key: 'jobs' },
        {
            title: t("ui.billingManagement.action"),
            key: 'action',
            render: (_, record) => (
                <Button type="primary" size="small" onClick={() => handleAddCredits(record.institution_id)}>
                    Add Credits
                </Button>
            )
        }
    ];

    return (
        <div>
            <h2>{t("ui.billingManagement.title")}</h2>

            <div style={{ marginBottom: 24 }}>
                <Card>
                    <Tabs
                        defaultActiveKey="1"
                        items={[
                            {
                                key: '1',
                                label: t("ui.billingManagement.active_subs"),
                                children: (
                                    <Table scroll={{ x: 'max-content' }}
                                        columns={columns}
                                        dataSource={tableData}
                                        rowKey="institution_id"
                                        loading={loading}
                                    />
                                )
                            },
                            {
                                key: '2',
                                label: t("ui.billingManagement.ai_usage"),
                                children: (
                                    <Table scroll={{ x: 'max-content' }}
                                        columns={aiCreditColumns}
                                        dataSource={aiUsageStats}
                                        rowKey="institution_id"
                                        loading={loading}
                                    />
                                )
                            },
                            {
                                key: '3',
                                label: t("ui.billingManagement.pricing_plans"),
                                children: (
                                    <Table scroll={{ x: 'max-content' }}
                                        columns={plansColumns}
                                        dataSource={plans}
                                        rowKey="id"
                                        pagination={false}
                                    />
                                )
                            }
                        ]}
                    />
                </Card>
            </div>

            <Modal title={t("ui.billingManagement.change_sub_plan")} open={isModalVisible} onOk={handleOk} onCancel={() => setIsModalVisible(false)}>
                <p>{t("ui.billingManagement.select_plan")}</p>
                <Select style={{ width: '100%' }} value={selectedPlan || undefined} onChange={setSelectedPlan}>
                    {plans.map(p => (
                        <Option key={p.id} value={p.id}>{p.name} - ${p.price}/mo</Option>
                    ))}
                </Select>
            </Modal>

            <Modal
                title={t("ui.billingManagement.add_credits")}
                open={isCreditModalVisible}
                onOk={handleSubmitCredits}
                onCancel={() => setIsCreditModalVisible(false)}
            >
                <Form form={creditForm} layout="vertical">
                    <Form.Item
                        name="amount"
                        label="Amount ($)"
                        rules={[{ required: true, message: 'Please enter amount' }]}
                    >
                        <InputNumber
                            style={{ width: '100%' }}
                            min={1}
                            step={0.01}
                            prefix="$"
                        />
                    </Form.Item>
                    <Form.Item name="note" label={t("ui.billingManagement.note")}>
                        <Input placeholder={t("ui.billingManagement.reason_ph")} />
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
};

export default BillingManagement;
