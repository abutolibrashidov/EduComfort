import React, { useState, useEffect, useCallback } from 'react';
import {
    Card, Form, Input, Select, Button, message, List, Tag, Modal,
    Typography, Space, Tooltip, Badge, Skeleton, Empty
} from 'antd';
import {
    SendOutlined, TeamOutlined, BankOutlined, GlobalOutlined,
    DeleteOutlined, ExclamationCircleOutlined, ReloadOutlined,
    UserOutlined, CalendarOutlined, SoundOutlined,
} from '@ant-design/icons';
import api from '../../api/axiosClient';

import { useTranslation } from 'react-i18next';
const { Option } = Select;
const { TextArea } = Input;
const { Text, Title } = Typography;

const audienceColors = {
    all: 'blue',
    institutions: 'purple',
    learners: 'green',
    teachers: 'orange',
    students: 'cyan',
};

const audienceLabels = {
    all: 'All Users',
    institutions: 'Institutions',
    learners: 'Learners',
    teachers: 'Teachers',
    students: 'Students',
};

const PlatformMessaging = () => {
    const { t } = useTranslation();
    const [sendLoading, setSendLoading] = useState(false);
    const [listLoading, setListLoading] = useState(true);
    const [form] = Form.useForm();
    const [announcements, setAnnouncements] = useState([]);

    const fetchAnnouncements = useCallback(async () => {
        setListLoading(true);
        try {
            const res = await api.get('/announcements/');
            setAnnouncements(res.data || []);
        } catch (error) {
            console.error('Failed to load announcements:', error);
            message.error(t("ui.platformMessaging.load_failed"));
        } finally {
            setListLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchAnnouncements();
    }, [fetchAnnouncements]);

    const handleSend = async (values) => {
        setSendLoading(true);
        try {
            await api.post('/announcements/', {
                title: values.subject,
                content: values.message,
                target_audience: values.recipient,
            });
            message.success(t("ui.platformMessaging.sent"));
            form.resetFields();
            await fetchAnnouncements(); // Refresh the real list
        } catch (error) {
            console.error(error);
            const detail = error.response?.data?.detail || t("ui.platformMessaging.send_failed");
            message.error(detail);
        } finally {
            setSendLoading(false);
        }
    };

    const handleDelete = (id, title) => {
        Modal.confirm({
            title: t("ui.platformMessaging.delete_title"),
            icon: <ExclamationCircleOutlined style={{ color: '#ff4d4f' }} />,
            content: (
                <span>
                    Are you sure you want to permanently delete <strong>"{title}"</strong>?
                    <br />
                    <Text type="secondary" style={{ fontSize: 12 }}>{t("ui.platformMessaging.delete_desc")}</Text>
                </span>
            ),
            okText: t("ui.platformMessaging.yes_delete"),
            okType: 'danger',
            cancelText: t("ui.platformMessaging.cancel"),
            onOk: async () => {
                try {
                    await api.delete(`/announcements/${id}`);
                    message.success(t("ui.platformMessaging.deleted"));
                    setAnnouncements(prev => prev.filter(a => a.id !== id));
                } catch (err) {
                    message.error(err.response?.data?.detail || t("ui.platformMessaging.delete_failed"));
                }
            },
        });
    };

    return (
        <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 24 }}>
                <SoundOutlined style={{ fontSize: 28, color: '#1A1A2E' }} />
                <div>
                    <Title level={3} style={{ margin: 0 }}>{t("ui.platformMessaging.title")}</Title>
                    <Text type="secondary">{t("ui.platformMessaging.subtitle")}</Text>
                </div>
            </div>

            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                {/* --- Compose Form --- */}
                <div style={{ flex: '2 1 340px' }}>
                    <Card
                        title={<><SendOutlined /> {t("ui.platformMessaging.compose")}</>}
                        style={{
                            borderRadius: 12,
                            boxShadow: '0 2px 12px rgba(0,0,0,0.08)',
                            border: '1px solid #e8e8e8',
                        }}
                    >
                        <Form form={form} layout="vertical" onFinish={handleSend}>
                            <Form.Item
                                name="recipient"
                                label={t("ui.platformMessaging.recipients")}
                                rules={[{ required: true, message: 'Please select a recipient' }]}
                                initialValue="all"
                            >
                                <Select size="large">
                                    <Option value="all">
                                        <GlobalOutlined /> All Users (Global)
                                    </Option>
                                    <Option value="institutions">
                                        <BankOutlined /> {t("ui.platformMessaging.all_institutions")}
                                    </Option>
                                    <Option value="learners">
                                        <TeamOutlined /> {t("ui.platformMessaging.all_individual")}
                                    </Option>
                                    <Option value="teachers">
                                        <UserOutlined /> {t("ui.platformMessaging.all_teachers")}
                                    </Option>
                                    <Option value="students">
                                        <TeamOutlined /> {t("ui.platformMessaging.all_students")}
                                    </Option>
                                </Select>
                            </Form.Item>

                            <Form.Item
                                name="subject"
                                label={t("ui.platformMessaging.subject")}
                                rules={[{ required: true, message: 'Title is required' }]}
                            >
                                <Input size="large" placeholder={t("ui.platformMessaging.subject_ph")} />
                            </Form.Item>

                            <Form.Item
                                name="message"
                                label={t("ui.platformMessaging.content")}
                                rules={[{ required: true, message: 'Content is required' }]}
                            >
                                <TextArea rows={5} placeholder={t("ui.platformMessaging.content_ph")} />
                            </Form.Item>

                            <Button
                                type="primary"
                                htmlType="submit"
                                icon={<SendOutlined />}
                                loading={sendLoading}
                                block
                                size="large"
                                style={{ background: '#1A1A2E' }}
                            >
                                Send Broadcast
                            </Button>
                        </Form>
                    </Card>
                </div>

                {/* --- Announcement History --- */}
                <div style={{ flex: '3 1 380px' }}>
                    <Card
                        title={
                            <Space>
                                <SoundOutlined />
                                <span>{t("ui.platformMessaging.sent_list")}</span>
                                <Badge count={announcements.length} showZero color="#1A1A2E" />
                            </Space>
                        }
                        extra={
                            <Tooltip title={t("ui.platformMessaging.refresh")}>
                                <Button
                                    type="text"
                                    icon={<ReloadOutlined />}
                                    onClick={fetchAnnouncements}
                                    loading={listLoading}
                                />
                            </Tooltip>
                        }
                        style={{
                            borderRadius: 12,
                            boxShadow: '0 2px 12px rgba(0,0,0,0.08)',
                            border: '1px solid #e8e8e8',
                        }}
                    >
                        {listLoading ? (
                            <Skeleton active paragraph={{ rows: 4 }} />
                        ) : announcements.length === 0 ? (
                            <Empty description={t("ui.platformMessaging.none")} image={Empty.PRESENTED_IMAGE_SIMPLE} />
                        ) : (
                            <List
                                dataSource={announcements}
                                renderItem={item => (
                                    <List.Item
                                        key={item.id}
                                        style={{
                                            padding: '14px 0',
                                            borderBottom: '1px solid #f0f0f0',
                                            alignItems: 'flex-start',
                                        }}
                                        extra={
                                            <Tooltip title={t("ui.platformMessaging.delete_title")}>
                                                <Button
                                                    type="text"
                                                    danger
                                                    icon={<DeleteOutlined />}
                                                    onClick={() => handleDelete(item.id, item.title)}
                                                />
                                            </Tooltip>
                                        }
                                    >
                                        <List.Item.Meta
                                            title={
                                                <Space wrap>
                                                    <Text strong style={{ fontSize: 15 }}>{item.title}</Text>
                                                    <Tag color={audienceColors[item.target_audience] || 'default'}>
                                                        {audienceLabels[item.target_audience] || item.target_audience}
                                                    </Tag>
                                                </Space>
                                            }
                                            description={
                                                <div>
                                                    <Text style={{ display: 'block', marginBottom: 6, color: '#555' }}>
                                                        {item.content}
                                                    </Text>
                                                    <Space size={16} style={{ fontSize: 12, color: '#999' }}>
                                                        <span><UserOutlined /> {item.author_name}</span>
                                                        <span>
                                                            <CalendarOutlined /> {new Date(item.created_at).toLocaleString('en-GB', {
                                                                day: '2-digit', month: 'short', year: 'numeric',
                                                                hour: '2-digit', minute: '2-digit'
                                                            })}
                                                        </span>
                                                    </Space>
                                                </div>
                                            }
                                        />
                                    </List.Item>
                                )}
                            />
                        )}
                    </Card>
                </div>
            </div>
        </div>
    );
};

export default PlatformMessaging;
