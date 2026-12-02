import React, { useState } from 'react';
import { Button, Modal, Form, Input, Select, message } from 'antd';
import { useTranslation } from 'react-i18next';
import axiosClient from '../api/axiosClient';

const { TextArea } = Input;
const { Option } = Select;

/* The "Leave feedback" form. Opened from the profile menu in the panel header (PanelShell). */
const FeedbackWidget = ({ open, onClose }) => {
    const { t } = useTranslation();
    const [loading, setLoading] = useState(false);
    const [form] = Form.useForm();

    const handleCancel = () => {
        onClose();
        form.resetFields();
    };

    const onFinish = async (values) => {
        setLoading(true);
        try {
            await axiosClient.post('/feedbacks/', values);
            message.success(t('feedback.success', 'Thank you! Your feedback has been submitted.'));
            onClose();
            form.resetFields();
        } catch (error) {
            console.error('Failed to submit feedback:', error);
            message.error(t('feedback.error', 'Failed to submit feedback. Please try again.'));
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
            <Modal
                title={t('feedback.title', 'Leave Feedback')}
                open={open}
                onCancel={handleCancel}
                footer={null}
            >
                <Form
                    form={form}
                    layout="vertical"
                    onFinish={onFinish}
                    initialValues={{ type: 'general' }}
                >
                    <Form.Item
                        name="type"
                        label={t('feedback.type_label', 'Feedback Type')}
                        rules={[{ required: true, message: t('feedback.type_required', 'Please select a type') }]}
                    >
                        <Select>
                            <Option value="bug">{t('feedback.type_bug', 'Report a Bug')}</Option>
                            <Option value="enhancement">{t('feedback.type_enhancement', 'Suggest an Enhancement')}</Option>
                            <Option value="general">{t('feedback.type_general', 'General Feedback')}</Option>
                        </Select>
                    </Form.Item>

                    <Form.Item
                        name="content"
                        label={t('feedback.content_label', 'Your Feedback')}
                        rules={[{ required: true, message: t('feedback.content_required', 'Please enter your feedback') }]}
                    >
                        <TextArea
                            rows={4}
                            placeholder={t('feedback.content_placeholder', 'Tell us what you think or how we can improve...')}
                        />
                    </Form.Item>

                    <Form.Item style={{ marginBottom: 0, textAlign: 'right' }}>
                        <Button onClick={handleCancel} style={{ marginRight: 8 }}>
                            {t('common.cancel', 'Cancel')}
                        </Button>
                        <Button type="primary" htmlType="submit" loading={loading}>
                            {t('common.send', 'Submit')}
                        </Button>
                    </Form.Item>
                </Form>
            </Modal>
        </>
    );
};

export default FeedbackWidget;
