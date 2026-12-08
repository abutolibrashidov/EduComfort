import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Form,
  Input,
  Button,
  Steps,
  message,
  Select,
  Upload,
  DatePicker,
} from 'antd';
import {
  UserOutlined,
  MailOutlined,
  PhoneOutlined,
  HomeOutlined,
  UploadOutlined,
  CheckCircleOutlined,
} from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import './ProfileSetup.css';

import { useTranslation } from 'react-i18next';
const { Option } = Select;

const ProfileSetup = () => {
  const { t } = useTranslation();
  const [currentStep, setCurrentStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({});
  const [form] = Form.useForm();
  const navigate = useNavigate();

  const steps = [
    {
      title: t("ui.profileSetup.step_personal"),
      icon: <UserOutlined />,
    },
    {
      title: t("ui.profileSetup.step_contact"),
      icon: <PhoneOutlined />,
    },
    {
      title: t("ui.profileSetup.step_additional"),
      icon: <HomeOutlined />,
    },
  ];

  const handleNext = async () => {
    try {
      const values = await form.validateFields();
      setFormData({ ...formData, ...values });
      
      if (currentStep < steps.length - 1) {
        setCurrentStep(currentStep + 1);
      } else {
        await handleSubmit({ ...formData, ...values });
      }
    } catch (error) {
      console.error('Validation failed:', error);
    }
  };

  const handlePrevious = () => {
    setCurrentStep(currentStep - 1);
  };

  const handleSubmit = async (data) => {
    setLoading(true);
    try {
      await axiosClient.post('/public/profile-setup', data);
      message.success(t("ui.profileSetup.done"));
      setTimeout(() => {
        navigate('/login');
      }, 1500);
    } catch (error) {
      message.error(error.response?.data?.detail || t("ui.profileSetup.failed"));
      console.error('Error:', error);
    } finally {
      setLoading(false);
    }
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case 0:
        return (
          <>
            <Form.Item
              name="first_name"
              label={t("ui.profileSetup.first_name")}
              rules={[{ required: true, message: 'Please enter your first name' }]}
            >
              <Input
                prefix={<UserOutlined />}
                placeholder={t("ui.profileSetup.first_name_ph")}
                size="large"
              />
            </Form.Item>

            <Form.Item
              name="last_name"
              label={t("ui.profileSetup.last_name")}
              rules={[{ required: true, message: 'Please enter your last name' }]}
            >
              <Input
                prefix={<UserOutlined />}
                placeholder={t("ui.profileSetup.last_name_ph")}
                size="large"
              />
            </Form.Item>

            <Form.Item
              name="date_of_birth"
              label={t("ui.profileSetup.dob")}
              rules={[{ required: true, message: 'Please select your date of birth' }]}
            >
              <DatePicker
                style={{ width: '100%' }}
                size="large"
                placeholder={t("ui.profileSetup.select_date")}
              />
            </Form.Item>

            <Form.Item
              name="gender"
              label={t("ui.profileSetup.gender")}
              rules={[{ required: true, message: 'Please select your gender' }]}
            >
              <Select size="large" placeholder={t("ui.profileSetup.select_gender")}>
                <Option value="male">{t("ui.profileSetup.male")}</Option>
                <Option value="female">{t("ui.profileSetup.female")}</Option>
                <Option value="other">{t("ui.profileSetup.other")}</Option>
              </Select>
            </Form.Item>
          </>
        );

      case 1:
        return (
          <>
            <Form.Item
              name="email"
              label={t("ui.profileSetup.email_address")}
              rules={[
                { type: 'email', message: 'Please enter a valid email' },
              ]}
            >
              <Input
                prefix={<MailOutlined />}
                placeholder="john.doe@example.com"
                size="large"
              />
            </Form.Item>

            <Form.Item
              name="phone_number"
              label={t("ui.profileSetup.phone_number")}
              rules={[{ required: true, message: 'Please enter your phone number' }]}
            >
              <Input
                prefix={<PhoneOutlined />}
                placeholder="+998 90 123 45 67"
                size="large"
              />
            </Form.Item>

            <Form.Item
              name="emergency_contact"
              label={t("ui.profileSetup.emergency")}
            >
              <Input
                prefix={<PhoneOutlined />}
                placeholder={t("ui.profileSetup.emergency_ph")}
                size="large"
              />
            </Form.Item>
          </>
        );

      case 2:
        return (
          <>
            <Form.Item
              name="address"
              label={t("ui.profileSetup.address")}
              rules={[{ required: true, message: 'Please enter your address' }]}
            >
              <Input.TextArea
                prefix={<HomeOutlined />}
                placeholder={t("ui.profileSetup.address_ph")}
                rows={3}
                size="large"
              />
            </Form.Item>

            <Form.Item
              name="parent_name"
              label={t("ui.profileSetup.parent_name")}
            >
              <Input
                prefix={<UserOutlined />}
                placeholder={t("ui.profileSetup.parent_name_ph")}
                size="large"
              />
            </Form.Item>

            <Form.Item
              name="parent_phone"
              label={t("ui.profileSetup.parent_phone")}
            >
              <Input
                prefix={<PhoneOutlined />}
                placeholder={t("ui.profileSetup.parent_phone_ph")}
                size="large"
              />
            </Form.Item>

            <Form.Item
              name="avatar"
              label={t("ui.profileSetup.picture")}
            >
              <Upload
                name="avatar"
                listType="picture-card"
                maxCount={1}
                beforeUpload={() => false}
              >
                <div>
                  <UploadOutlined />
                  <div style={{ marginTop: 8 }}>{t("ui.profileSetup.upload")}</div>
                </div>
              </Upload>
            </Form.Item>
          </>
        );

      default:
        return null;
    }
  };

  return (
    <div className="profile-setup-container">
      <div className="profile-setup-content">
        <div className="profile-setup-header">
          <h1>{t("ui.profileSetup.title")}</h1>
          <p>{t("ui.profileSetup.subtitle")}</p>
        </div>

        <Card className="profile-setup-card">
          <Steps current={currentStep} items={steps} className="setup-steps" />

          <Form
            form={form}
            layout="vertical"
            className="setup-form"
          >
            <div className="step-content">
              {renderStepContent()}
            </div>

            <div className="step-actions">
              {currentStep > 0 && (
                <Button size="large" onClick={handlePrevious}>
                  Previous
                </Button>
              )}
              
              {currentStep < steps.length - 1 ? (
                <Button
                  type="primary"
                  size="large"
                  onClick={handleNext}
                >
                  Next
                </Button>
              ) : (
                <Button
                  type="primary"
                  size="large"
                  icon={<CheckCircleOutlined />}
                  onClick={handleNext}
                  loading={loading}
                >
                  Complete Setup
                </Button>
              )}
            </div>
          </Form>
        </Card>

        <div className="setup-footer">
          <p>{t("ui.profileSetup.have_account")} <a href="/login">{t("ui.profileSetup.login")}</a></p>
        </div>
      </div>
    </div>
  );
};

export default ProfileSetup;