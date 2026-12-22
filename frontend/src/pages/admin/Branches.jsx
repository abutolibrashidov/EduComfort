import React, { useState, useEffect } from "react";
import {
  Table,
  Button,
  Space,
  Tag,
  Modal,
  Form,
  Input,
  message,
  Card,
  Row,
  Col,
  Popconfirm,
  Select,
  Transfer,
} from "antd";
import { AnimatedStatistic as Statistic } from "../../components/panel/CountUp";
import {
  PlusOutlined,
  EditOutlined,
  DeleteOutlined,
  BranchesOutlined,
  EnvironmentOutlined,
  PhoneOutlined,
  TeamOutlined,
  UserOutlined,
  ClockCircleOutlined,
  UserAddOutlined,
} from "@ant-design/icons";
import axiosClient from "../../api/axiosClient";
import MyPageHeader from "../../components/PageHeader";
import { useTranslation } from "react-i18next";

const { TextArea } = Input;
const { Option } = Select;

export default function Branches() {
  const { t } = useTranslation();
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    students: 0,
    teachers: 0,
  });

  // Assign Members State
  const [assignModalVisible, setAssignModalVisible] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState(null);
  const [allUsers, setAllUsers] = useState([]); // All available users
  const [targetKeys, setTargetKeys] = useState([]); // IDs of users to assign
  const [assignLoading, setAssignLoading] = useState(false);

  const [form] = Form.useForm();

  const fetchBranches = async () => {
    setLoading(true);
    try {
      const response = await axiosClient.get("/branches");
      setBranches(response.data);

      // Calculate stats
      const active = response.data.filter(b => b.is_active).length;
      setStats({
        total: response.data.length,
        active: active,
        students: response.data.reduce((sum, b) => sum + (b.student_count || 0), 0),
        teachers: response.data.reduce((sum, b) => sum + (b.teacher_count || 0), 0),
      });
    } catch (error) {
      message.error(t("ui.branches.yuklab_bolmadi"));
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const fetchUsers = async () => {
    try {
      // Fetch all users to populate the transfer list
      // Limit to 1000 for now. In real app, search/pagination preferred.
      const response = await axiosClient.get("/admin/users/?limit=1000");
      setAllUsers(response.data.map(u => ({
        key: u.id,
        title: `${u.first_name} ${u.last_name || ''} (${u.role})`,
        description: u.email,
        disabled: false // Only disable if needed
      })));
    } catch (error) {
      console.error("Failed to fetch users:", error);
      message.warning(t("ui.branches.foydalanuvchilar_yuklanmadi"));
    }
  };

  useEffect(() => {
    fetchBranches();
  }, []);

  const handleAdd = () => {
    setEditingBranch(null);
    form.resetFields();
    setIsModalVisible(true);
  };

  const handleEdit = (record) => {
    setEditingBranch(record);
    form.setFieldsValue({
      name: record.name,
      address: record.address,
      phone_number: record.phone_number,
      description: record.description,
      is_active: record.is_active,
    });
    setIsModalVisible(true);
  };

  const handleAssignMembers = (record) => {
    setSelectedBranch(record);
    setTargetKeys([]); // Reset selection
    fetchUsers(); // Refresh users list
    setAssignModalVisible(true);
  };

  const submitAssignment = async () => {
    if (!selectedBranch || targetKeys.length === 0) {
      message.warning(t("ui.branches.foydalanuvchi_tanlang"));
      return;
    }
    setAssignLoading(true);
    try {
      await axiosClient.post(`/branches/${selectedBranch.id}/assign-users`, {
        user_ids: targetKeys
      });
      message.success(`Users assigned to ${selectedBranch.name} successfully!`);
      setAssignModalVisible(false);
      fetchBranches(); // Refresh to update counts
    } catch (error) {
      console.error("Assignment failed:", error);
      message.error(t("ui.branches.biriktirib_bolmadi"));
    } finally {
      setAssignLoading(false);
    }
  };

  const filterOption = (inputValue, option) =>
    option.description.indexOf(inputValue) > -1 || option.title.toLowerCase().indexOf(inputValue.toLowerCase()) > -1;

  const handleSubmit = async (values) => {
    try {
      if (editingBranch) {
        await axiosClient.put(`/branches/${editingBranch.id}`, values);
        message.success(t("ui.branches.yangilandi"));
      } else {
        await axiosClient.post("/branches", values);
        message.success(t("ui.branches.yaratildi"));
      }

      setIsModalVisible(false);
      form.resetFields();
      fetchBranches();
    } catch (error) {
      message.error(error.response?.data?.detail || t("ui.branches.amal_bajarilmadi"));
    }
  };

  const handleDelete = async (id) => {
    try {
      await axiosClient.delete(`/branches/${id}`);
      message.success(t("ui.branches.ochirildi"));
      fetchBranches();
    } catch (error) {
      message.error(t("ui.branches.ochirib_bolmadi"));
    }
  };

  const columns = [
    {
      title: t("ui.branches.nomi"),
      dataIndex: "name",
      key: "name",
      render: (text) => (
        <Space>
          <BranchesOutlined style={{ color: "#4F46E5" }} />
          <span style={{ fontWeight: 500 }}>{text}</span>
        </Space>
      ),
    },
    {
      title: t("ui.branches.manzil"),
      dataIndex: "address",
      key: "address",
      render: (text) => (
        <Space>
          <EnvironmentOutlined style={{ color: "#52c41a" }} />
          {text}
        </Space>
      ),
    },
    {
      title: t("ui.branches.telefon"),
      dataIndex: "phone_number",
      key: "phone",
      render: (text) => (
        <Space>
          <PhoneOutlined />
          {text}
        </Space>
      ),
    },
    {
      title: t("ui.branches.oquvchilar"),
      dataIndex: "student_count",
      key: "students",
      render: (count) => (
        <Tag color="blue" icon={<UserOutlined />}>
          {count || 0}
        </Tag>
      ),
    },
    {
      title: t("ui.branches.oqituvchilar"),
      dataIndex: "teacher_count",
      key: "teachers",
      render: (count) => (
        <Tag color="purple" icon={<TeamOutlined />}>
          {count || 0}
        </Tag>
      ),
    },
    {
      title: t("ui.branches.holat"),
      dataIndex: "is_active",
      key: "status",
      render: (active) => (
        <Tag color={active ? "green" : "red"}>
          {active ? t("ui.branches.faol_katta") : t("ui.branches.nofaol_katta")}
        </Tag>
      ),
    },
    {
      title: t("ui.branches.amallar"),
      key: "actions",
      render: (_, record) => (
        <Space>
          <Button
            type="primary"
            ghost
            icon={<UserAddOutlined />}
            size="small"
            onClick={() => handleAssignMembers(record)}
          >
            Add Members
          </Button>
          <Button
            type="link"
            icon={<EditOutlined />}
            onClick={() => handleEdit(record)}
          >
            Edit
          </Button>
          <Popconfirm
            title={t("ui.branches.ochirish_savol")}
            description={t("ui.branches.qaytarib_bolmaydi")}
            onConfirm={() => handleDelete(record.id)}
            okText={t("ui.branches.ochirish")}
            cancelText={t("ui.branches.bekor")}
            okButtonProps={{ danger: true }}
          >
            <Button type="link" danger icon={<DeleteOutlined />}>
              {t("ui.branches.ochirish")}
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: 24, background: "#F5F6FA" }}>
      <MyPageHeader
        title={t("ui.branches.sarlavha")}
        subTitle={t("ui.branches.tavsif")}
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
            {t("ui.branches.qoshish")}
          </Button>
        }
      />

      {/* Stats Cards */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title={t("ui.branches.jami_filiallar")}
              value={stats.total}
              prefix={<BranchesOutlined style={{ color: "#4F46E5" }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title={t("ui.branches.faol_filiallar")}
              value={stats.active}
              prefix={<ClockCircleOutlined style={{ color: "#52c41a" }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title={t("ui.branches.jami_oquvchilar")}
              value={stats.students}
              prefix={<UserOutlined style={{ color: "#722ed1" }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <Card>
            <Statistic
              title={t("ui.branches.jami_oqituvchilar")}
              value={stats.teachers}
              prefix={<TeamOutlined style={{ color: "#faad14" }} />}
            />
          </Card>
        </Col>
      </Row>

      {/* Branches Table */}
      <Card>
        <Table
          columns={columns}
          dataSource={branches}
          rowKey="id"
          loading={loading}
          scroll={{ x: 750 }}
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            showTotal: (total) => `Total ${total} branches`,
          }}
        />
      </Card>

      {/* Add/Edit Modal */}
      <Modal
        title={editingBranch ? t("ui.branches.tahrirlash") : t("ui.branches.yangi_filial")}
        open={isModalVisible}
        onCancel={() => {
          setIsModalVisible(false);
          form.resetFields();
        }}
        footer={null}
        width={600}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
          initialValues={{ is_active: true }}
        >
          <Form.Item
            name="name"
            label={t("ui.branches.nomi")}
            rules={[{ required: true, message: t("ui.branches.nom_kiriting") }]}
          >
            <Input
              prefix={<BranchesOutlined />}
              placeholder={t("ui.branches.asosiy_filial")}
              size="large"
            />
          </Form.Item>

          <Form.Item
            name="address"
            label={t("ui.branches.manzil")}
            rules={[{ required: true, message: t("ui.branches.manzil_kiriting") }]}
          >
            <Input
              prefix={<EnvironmentOutlined />}
              placeholder="123 Main Street, Tashkent"
              size="large"
            />
          </Form.Item>

          <Form.Item
            name="phone_number"
            label={t("ui.branches.telefon_raqami")}
            rules={[{ required: true, message: t("ui.branches.telefon_kiriting") }]}
          >
            <Input
              prefix={<PhoneOutlined />}
              placeholder="+998 90 123 45 67"
              size="large"
            />
          </Form.Item>

          <Form.Item name="description" label={t("ui.branches.tavsif_label")}>
            <TextArea
              rows={4}
              placeholder={t("ui.branches.tavsif_placeholder")}
            />
          </Form.Item>

          <Form.Item
            name="is_active"
            label={t("ui.branches.holat")}
            rules={[{ required: true }]}
          >
            <Select size="large">
              <Option value={true}>{t("ui.branches.faol")}</Option>
              <Option value={false}>{t("ui.branches.nofaol")}</Option>
            </Select>
          </Form.Item>

          <Form.Item>
            <Space style={{ width: "100%", justifyContent: "flex-end" }}>
              <Button onClick={() => setIsModalVisible(false)}>{t("ui.branches.bekor")}</Button>
              <Button type="primary" htmlType="submit">
                {editingBranch ? t("ui.branches.saqlash") : t("ui.branches.yaratish")}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Convert Assignment Modal */}
      <Modal
        title={`Assign Members to ${selectedBranch?.name}`}
        open={assignModalVisible}
        onOk={submitAssignment}
        onCancel={() => setAssignModalVisible(false)}
        okText={t("ui.branches.tanlanganlarni_biriktirish")}
        confirmLoading={assignLoading}
        width={700}
      >
        <div style={{ marginBottom: 16 }}>
          Select students and teachers to move to this branch.
          <br />
          <span style={{ color: '#faad14', fontSize: 12 }}>
            Note: Users will be moved from their current branch to this one.
          </span>
        </div>
        <Transfer
          dataSource={allUsers}
          showSearch
          filterOption={filterOption}
          targetKeys={targetKeys}
          onChange={setTargetKeys}
          render={item => item.title}
          listStyle={{
            width: 300,
            height: 400,
          }}
          pagination
        />
      </Modal>
    </div>
  );
}