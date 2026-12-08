import React, { useState } from 'react';
import { Card, Form, Input, Button, message, Divider, Avatar, Upload } from 'antd';
import { UserOutlined, LockOutlined, SaveOutlined, CrownOutlined, UploadOutlined } from '@ant-design/icons';
import { getCurrentUser } from '../../api/auth';
import { updatePlatformProfile } from '../../services/platformService';
import { API_BASE_URL } from '../../api/config';

import { useTranslation } from 'react-i18next';
const PlatformProfile = () => {
    const { t } = useTranslation();
    const user = getCurrentUser();
    const [loading, setLoading] = useState(false);
    const [form] = Form.useForm();

    const onFinish = async (values) => {
        setLoading(true);
        const payload = { ...values };
        delete payload.confirm_password;
        if (!payload.password) {
            delete payload.password;
        }

        try {
            await updatePlatformProfile(user.id, payload);

            // ✅ Update localStorage so name reflects immediately everywhere
            const currentUser = JSON.parse(localStorage.getItem('sp_user') || '{}');
            const updated = {
                ...currentUser,
                ...payload
            };
            localStorage.setItem('sp_user', JSON.stringify(updated));

            message.success(t("ui.platformProfile.updated"));
        } catch (error) {
            console.error('Update error:', error);
            const msg = error.response?.data?.detail || t("ui.platformProfile.update_failed");
            message.error(msg);
        } finally {
            setLoading(false);
        }
    };

    const handleAvatarUpload = async (info) => {
        if (info.file.status === 'uploading') {
            setLoading(true);
            return;
        }
        if (info.file.status === 'done') {
            const avatarUrl = info.file.response.url;

            // Update local user data
            const currentUser = JSON.parse(localStorage.getItem('sp_user') || '{}');
            const updated = {
                ...currentUser,
                avatar: avatarUrl
            };
            localStorage.setItem('sp_user', JSON.stringify(updated));

            message.success(t("ui.platformProfile.avatar_updated"));
            setLoading(false);
            window.location.reload();
        } else if (info.file.status === 'error') {
            message.error(t("ui.platformProfile.avatar_failed"));
            setLoading(false);
        }
    };

    const initials = `${user?.first_name?.[0] ?? ''}${user?.last_name?.[0] ?? ''}`.toUpperCase() || 'PO';

    return (
        <div style={{ maxWidth: 600, margin: '0 auto' }}>
            <h2>{t("ui.platformProfile.title")}</h2>

            <Card
                style={{ borderRadius: 12, boxShadow: '0 2px 12px rgba(0,0,0,0.08)' }}
            >
                <div style={{ textAlign: 'center', marginBottom: 24 }}>
                    <div style={{ position: 'relative', width: 80, height: 80, margin: '0 auto 12px' }}>
                        <Avatar
                            size={80}
                            src={user?.avatar}
                            style={{ backgroundColor: '#1A1A2E', fontSize: 28 }}
                        >
                            {!user?.avatar && initials}
                        </Avatar>
                        <Upload
                            name="file"
                            action={`${API_BASE_URL}/api/upload/avatar`}
                            headers={{
                                Authorization: `Bearer ${localStorage.getItem('sp_token')}`
                            }}
                            showUploadList={false}
                            onChange={handleAvatarUpload}
                            style={{
                                position: 'absolute',
                                bottom: 0,
                                right: 0
                            }}
                        >
                            <Button
                                shape="circle"
                                icon={<UploadOutlined />}
                                size="small"
                                style={{
                                    position: 'absolute',
                                    bottom: 0,
                                    right: 0,
                                    background: '#fff'
                                }}
                            />
                        </Upload>
                    </div>
                    <h3 style={{ margin: 0 }}>{user?.first_name} {user?.last_name}</h3>
                    <p style={{ color: '#888', margin: '4px 0 0' }}>
                        <CrownOutlined /> {t("ui.platformProfile.owner")}
                    </p>
                    <p style={{ color: '#aaa', fontSize: 12, marginTop: 4 }}>
                        Update your name below to change how it appears as announcement author
                    </p>
                </div>

                <Divider />

                <Form
                    form={form}
                    layout="vertical"
                    initialValues={{
                        email: user?.email,
                        first_name: user?.first_name,
                        last_name: user?.last_name,
                        phone_number: user?.phone_number,
                    }}
                    onFinish={onFinish}
                >
                    <Form.Item
                        label={t("ui.platformProfile.first_name")}
                        name="first_name"
                        rules={[{ required: true, message: 'First name is required' }]}
                    >
                        <Input prefix={<UserOutlined />} size="large" placeholder={t("ui.platformProfile.first_name_ph")} />
                    </Form.Item>

                    <Form.Item
                        label={t("ui.platformProfile.last_name")}
                        name="last_name"
                        rules={[{ required: true, message: 'Last name is required' }]}
                    >
                        <Input prefix={<UserOutlined />} size="large" placeholder="e.g. Rashidov" />
                    </Form.Item>

                    <Form.Item
                        label={t("ui.platformProfile.phone")}
                        name="phone_number"
                    >
                        <Input prefix={<UserOutlined />} size="large" placeholder="+998..." />
                    </Form.Item>

                    <Form.Item
                        label={t("ui.platformProfile.email")}
                        name="email"
                        rules={[{ type: 'email', message: 'Please enter a valid email' }]}
                    >
                        <Input prefix={<UserOutlined />} size="large" />
                    </Form.Item>

                    <Divider dashed />
                    <h3>{t("ui.platformProfile.change_password")}</h3>
                    <p style={{ fontSize: 12, color: '#888' }}>{t("ui.platformProfile.keep_password")}</p>

                    <Form.Item
                        label={t("ui.platformProfile.new_password")}
                        name="password"
                        rules={[{ min: 6, message: 'Password must be at least 6 characters' }]}
                    >
                        <Input.Password prefix={<LockOutlined />} size="large" placeholder={t("ui.platformProfile.new_password")} />
                    </Form.Item>

                    <Form.Item
                        label={t("ui.platformProfile.confirm_password")}
                        name="confirm_password"
                        dependencies={['password']}
                        rules={[
                            ({ getFieldValue }) => ({
                                validator(_, value) {
                                    if (!value || getFieldValue('password') === value) {
                                        return Promise.resolve();
                                    }
                                    return Promise.reject(new Error('Passwords do not match!'));
                                },
                            }),
                        ]}
                    >
                        <Input.Password prefix={<LockOutlined />} size="large" placeholder={t("ui.platformProfile.confirm_new_password")} />
                    </Form.Item>

                    <Form.Item>
                        <Button
                            type="primary"
                            htmlType="submit"
                            icon={<SaveOutlined />}
                            loading={loading}
                            block
                            size="large"
                            style={{ background: '#1A1A2E' }}
                        >
                            Save Changes
                        </Button>
                    </Form.Item>
                </Form>
            </Card>
        </div>
    );
};

export default PlatformProfile;
