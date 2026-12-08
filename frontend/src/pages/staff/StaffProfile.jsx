import React, { useState, useEffect } from "react";
import {
  Card,
  Form,
  Input,
  Button,
  Row,
  Col,
  Upload,
  message,
  Avatar,
  Divider,
  Space,
  Statistic,
  Tag,
  Descriptions,
  Spin,
} from "antd";
import {
  UserOutlined,
  MailOutlined,
  PhoneOutlined,
  HomeOutlined,
  UploadOutlined,
  SaveOutlined,
  LockOutlined,
  TeamOutlined,
  BankOutlined,
} from "@ant-design/icons";
import axiosClient from "../../api/axiosClient";
import PageHeader from "../../components/PageHeader";
import { API_BASE_URL } from "../../api/config";

import { useTranslation } from 'react-i18next';
const StaffProfile = () => {
  const { t } = useTranslation();
  const [form] = Form.useForm();
  const [passwordForm] = Form.useForm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profileData, setProfileData] = useState(null);
  const [avatarUrl, setAvatarUrl] = useState("");

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const response = await axiosClient.get("/staff/profile");
      setProfileData(response.data);
      form.setFieldsValue({
        first_name: response.data.first_name,
        last_name: response.data.last_name,
        email: response.data.email,
        phone: response.data.phone,
        address: response.data.address,
      });
      if (response.data.avatar) {
        setAvatarUrl(response.data.avatar);
      }
    } catch (error) {
      message.error(t("ui.staffProfile.load_failed"));
      console.error("Error fetching profile:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleProfileUpdate = async (values) => {
    setSaving(true);
    try {
      await axiosClient.put("/staff/profile", values);
      message.success(t("ui.staffProfile.updated"));
      fetchProfile();
    } catch (error) {
      message.error(t("ui.staffProfile.update_failed"));
      console.error("Error updating profile:", error);
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (values) => {
    if (values.new_password !== values.confirm_password) {
      message.error(t("ui.staffProfile.mismatch"));
      return;
    }

    try {
      await axiosClient.post("/staff/change-password", {
        current_password: values.current_password,
        new_password: values.new_password,
      });
      message.success(t("ui.staffProfile.pw_changed"));
      passwordForm.resetFields();
    } catch (error) {
      message.error(error.response?.data?.message || t("ui.staffProfile.pw_failed"));
      console.error("Error changing password:", error);
    }
  };

  const handleAvatarUpload = async (info) => {
    if (info.file.status === "done") {
      message.success(t("ui.staffProfile.avatar_ok"));
      setAvatarUrl(info.file.response.url);
    } else if (info.file.status === "error") {
      message.error(t("ui.staffProfile.avatar_failed"));
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: "50px" }}>
        <Spin size="large" />
      </div>
    );
  }

  return (
    <div style={{ padding: 24, background: "#F5F6FA" }}>
      <PageHeader
        title={t("ui.staffProfile.my_profile")}
        subTitle={t("ui.staffProfile.manage")}
      />

      <Row gutter={[16, 16]}>
        {/* Profile Overview Card */}
        <Col xs={24} lg={8}>
          <Card>
            <div style={{ textAlign: "center" }}>
              <Avatar
                size={120}
                icon={<UserOutlined />}
                src={avatarUrl}
                style={{ marginBottom: 16 }}
              />
              <Upload
                name="avatar"
                action={`${API_BASE_URL}/api/upload/avatar`}
                showUploadList={false}
                onChange={handleAvatarUpload}
              >
                <Button icon={<UploadOutlined />}>{t("ui.staffProfile.change_avatar")}</Button>
              </Upload>

              <Divider />

              <h2 style={{ marginBottom: 8 }}>
                {profileData?.first_name} {profileData?.last_name}
              </h2>
              <Tag color="purple" style={{ fontSize: 14 }}>
                Staff
              </Tag>

              <Divider />

              {/* Quick Stats */}
              <Row gutter={16}>
                <Col span={12}>
                  <Statistic
                    title={t("ui.staffProfile.users_managed")}
                    value={profileData?.stats?.total_users_managed || 0}
                    prefix={<TeamOutlined />}
                    valueStyle={{ fontSize: 20 }}
                  />
                </Col>
                <Col span={12}>
                  <Statistic
                    title="Branches"
                    value={profileData?.stats?.total_branches || 0}
                    prefix={<BankOutlined />}
                    valueStyle={{ fontSize: 20 }}
                  />
                </Col>
              </Row>
            </div>
          </Card>

          {/* Account Information */}
          <Card title={t("ui.staffProfile.account_info")} style={{ marginTop: 16 }}>
            <Descriptions column={1} size="small">
              <Descriptions.Item label={t("ui.staffProfile.employee_id")}>
                {profileData?.employee_id || "N/A"}
              </Descriptions.Item>
              <Descriptions.Item label={t("ui.staffProfile.join_date")}>
                {profileData?.join_date
                  ? new Date(profileData.join_date).toLocaleDateString()
                  : "N/A"}
              </Descriptions.Item>
              <Descriptions.Item label={t("ui.staffProfile.status")}>
                <Tag color={profileData?.status === "active" ? "green" : "red"}>
                  {profileData?.status || "N/A"}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Branch">
                {profileData?.branch || "N/A"}
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>

        {/* Profile Form and Password Change */}
        <Col xs={24} lg={16}>
          {/* Personal Information Form */}
          <Card title={t("ui.staffProfile.personal")} style={{ marginBottom: 16 }}>
            <Form
              form={form}
              layout="vertical"
              onFinish={handleProfileUpdate}
              autoComplete="off"
            >
              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item
                    label={t("ui.staffProfile.first_name")}
                    name="first_name"
                    rules={[
                      { required: true, message: "Please enter your first name" },
                    ]}
                  >
                    <Input
                      prefix={<UserOutlined />}
                      placeholder={t("ui.staffProfile.first_name")}
                      size="large"
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    label={t("ui.staffProfile.last_name")}
                    name="last_name"
                    rules={[
                      { required: true, message: "Please enter your last name" },
                    ]}
                  >
                    <Input
                      prefix={<UserOutlined />}
                      placeholder={t("ui.staffProfile.last_name")}
                      size="large"
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item
                    label={t("ui.staffProfile.email")}
                    name="email"
                    rules={[
                      { type: "email", message: "Please enter a valid email" },
                    ]}
                  >
                    <Input
                      prefix={<MailOutlined />}
                      placeholder={t("ui.staffProfile.email_opt")}
                      size="large"
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    label={t("ui.staffProfile.phone")}
                    name="phone"
                    rules={[
                      { required: true, message: "Please enter your phone number" },
                    ]}
                  >
                    <Input
                      prefix={<PhoneOutlined />}
                      placeholder={t("ui.staffProfile.phone_number")}
                      size="large"
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Form.Item label={t("ui.staffProfile.address")} name="address">
                <Input
                  prefix={<HomeOutlined />}
                  placeholder={t("ui.staffProfile.address")}
                  size="large"
                />
              </Form.Item>

              <Form.Item>
                <Button
                  type="primary"
                  htmlType="submit"
                  icon={<SaveOutlined />}
                  loading={saving}
                  size="large"
                  block
                >
                  Save Changes
                </Button>
              </Form.Item>
            </Form>
          </Card>

          {/* Change Password Card */}
          <Card title={t("ui.staffProfile.change_pw")}>
            <Form
              form={passwordForm}
              layout="vertical"
              onFinish={handlePasswordChange}
              autoComplete="off"
            >
              <Form.Item
                label={t("ui.staffProfile.current_pw")}
                name="current_password"
                rules={[
                  { required: true, message: "Please enter your current password" },
                ]}
              >
                <Input.Password
                  prefix={<LockOutlined />}
                  placeholder={t("ui.staffProfile.current_pw")}
                  size="large"
                />
              </Form.Item>

              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item
                    label={t("ui.staffProfile.new_pw")}
                    name="new_password"
                    rules={[
                      { required: true, message: "Please enter new password" },
                      { min: 6, message: "Password must be at least 6 characters" },
                    ]}
                  >
                    <Input.Password
                      prefix={<LockOutlined />}
                      placeholder={t("ui.staffProfile.new_pw")}
                      size="large"
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    label={t("ui.staffProfile.confirm_new_pw")}
                    name="confirm_password"
                    rules={[
                      { required: true, message: "Please confirm new password" },
                    ]}
                  >
                    <Input.Password
                      prefix={<LockOutlined />}
                      placeholder={t("ui.staffProfile.confirm_new_pw")}
                      size="large"
                    />
                  </Form.Item>
                </Col>
              </Row>

              <Form.Item>
                <Button
                  type="primary"
                  htmlType="submit"
                  icon={<LockOutlined />}
                  size="large"
                  block
                >
                  Change Password
                </Button>
              </Form.Item>
            </Form>
          </Card>
        </Col>
      </Row>
    </div>
  );
};

export default StaffProfile;