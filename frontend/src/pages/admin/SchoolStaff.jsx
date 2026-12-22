import React, { useState, useEffect } from 'react';
import {
    Table, Button, Space, Tag, Input, Select, Modal, Form,
    message, Card, Row, Col, Typography, Avatar,
    Popconfirm, Tooltip,
} from 'antd';
import { AnimatedStatistic as Statistic } from '../../components/panel/CountUp';
import {
    PlusOutlined, EditOutlined, DeleteOutlined, SearchOutlined,
    UserOutlined, TeamOutlined, DollarOutlined, PhoneOutlined,
    MailOutlined, IdcardOutlined,
} from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

const { Title, Text } = Typography;
const { Option } = Select;
const { Search } = Input;

// Map system roles to Uzbek display names
const ROLE_LABELS = {
    get teacher() { return i18n.t("ui.common.oqituvchi"); },
    get admin() { return i18n.t("ui.schoolStaff.direktor_mu_dir_orinbosari"); },
    get staff() { return i18n.t("ui.schoolStaff.xodim_moliyachi_kotib_va_b"); },
    get super_admin() { return i18n.t("ui.schoolStaff.bosh_administrator"); },
    get school_teacher() { return i18n.t("ui.common.oqituvchi"); },
    school_owner: "Maktab egasi",
    school_principal: "Direktor",
    school_registrar: "Kotib",
    get institution_admin() { return i18n.t("ui.schoolStaff.direktor_mu_dir_orinbosari"); },
};

const ROLE_COLORS = {
    teacher: 'blue',
    school_teacher: 'blue',
    admin: 'purple',
    school_principal: 'purple',
    school_registrar: 'purple',
    institution_admin: 'purple',
    staff: 'green',
    super_admin: 'red',
    school_owner: 'red',
};
// Every account that works at the school (students, parents and the platform are left out)
const STAFF_ROLES = Object.keys(ROLE_COLORS);
const TEACHER_ROLES = ['teacher', 'school_teacher'];
const ADMIN_ROLES = ['admin', 'super_admin', 'school_owner', 'school_principal', 'school_registrar', 'institution_admin'];

// For the creation form — which roles can be assigned
const CREATABLE_ROLES = [
    { value: 'teacher', get label() { return i18n.t("ui.common.oqituvchi"); } },
    { value: 'admin', get label() { return i18n.t("ui.schoolStaff.direktor_orinbosari_mu_dir"); } },
    { value: 'staff', get label() { return i18n.t("ui.schoolStaff.xodim_moliyachi_kotib_qoriqchi"); } },
];

export default function SchoolStaff() {
    const { t: tr } = useTranslation();
    const [staff, setStaff] = useState([]);
    const [loading, setLoading] = useState(false);
    const [searchText, setSearchText] = useState('');
    const [roleFilter, setRoleFilter] = useState(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form] = Form.useForm();

    useEffect(() => { fetchStaff(); }, [roleFilter, searchText]);

    const fetchStaff = async () => {
        setLoading(true);
        try {
            const params = { limit: 1000 };
            if (roleFilter) params.role = roleFilter;
            if (searchText) params.search = searchText;
            const { data } = await axiosClient.get('/admin/users/', { params });
            // Filter out students and platform_owner
            const filtered = data.filter(u => STAFF_ROLES.includes(u.role));
            setStaff(filtered);
        } catch {
            message.error(tr("ui.schoolStaff.xodimlarni_yuklashda_xato"));
        } finally {
            setLoading(false);
        }
    };

    const handleEdit = (record) => {
        setEditingId(record.id);
        form.setFieldsValue({
            first_name: record.first_name,
            last_name: record.last_name,
            phone_number: record.phone_number,
            email: record.email,
            role: record.role,
            position: record.position || '',
            monthly_salary: record.monthly_salary,
        });
        setIsModalOpen(true);
    };

    const handleSubmit = async (values) => {
        try {
            if (editingId) {
                await axiosClient.put(`/admin/users/${editingId}`, values);
                message.success(tr("ui.schoolStaff.xodim_malumotlari_yangilandi"));
            } else {
                // Create user with a default password
                const payload = {
                    ...values,
                    password: values.phone_number, // default: phone number as password
                    is_active: true,
                };
                await axiosClient.post('/admin/users/', payload);
                message.success(tr("ui.schoolStaff.xodim_muvaffaqiyatli_qoshildi_dastlabki_parol"));
            }
            setIsModalOpen(false);
            form.resetFields();
            setEditingId(null);
            fetchStaff();
        } catch (e) {
            const detail = e.response?.data?.detail;
            message.error(Array.isArray(detail) ? detail.map((d) => d.msg).join('; ') : typeof detail === 'string' ? detail : tr("ui.common.saqlashda_xato_yuz_berdi"));
        }
    };

    const handleDelete = async (id) => {
        try {
            await axiosClient.delete(`/admin/users/${id}`);
            message.success(tr("ui.schoolStaff.xodim_ochirildi"));
            fetchStaff();
        } catch {
            message.error(tr("ui.common.ochirishda_xato"));
        }
    };

    // Stats
    const teacherCount = staff.filter(s => TEACHER_ROLES.includes(s.role)).length;
    const adminCount = staff.filter(s => ADMIN_ROLES.includes(s.role)).length;
    const otherCount = staff.filter(s => s.role === 'staff').length;

    const columns = [
        {
            title: tr("ui.common.xodim"),
            key: 'name',
            render: (_, r) => (
                <Space>
                    <Avatar
                        style={{ backgroundColor: ROLE_COLORS[r.role] === 'blue' ? '#4F46E5' : ROLE_COLORS[r.role] === 'purple' ? '#722ed1' : '#52c41a' }}
                        icon={<UserOutlined />}
                    >
                        {r.first_name?.[0]}
                    </Avatar>
                    <div>
                        <Text strong>{r.first_name} {r.last_name}</Text>
                        {r.position && <div><Text type="secondary" style={{ fontSize: 12 }}>{r.position}</Text></div>}
                    </div>
                </Space>
            ),
        },
        {
            title: tr("ui.schoolStaff.lavozim_rol"),
            dataIndex: 'role',
            key: 'role',
            render: role => (
                <Tag color={ROLE_COLORS[role] || 'default'}>
                    {ROLE_LABELS[role] || role}
                </Tag>
            ),
        },
        {
            title: tr("ui.common.telefon"),
            dataIndex: 'phone_number',
            key: 'phone',
            render: p => p ? (
                <Space>
                    <PhoneOutlined style={{ color: '#52c41a' }} />
                    <Text>{p}</Text>
                </Space>
            ) : '—',
        },
        {
            title: 'Email',
            dataIndex: 'email',
            key: 'email',
            render: e => e ? (
                <Space>
                    <MailOutlined style={{ color: '#4F46E5' }} />
                    <Text>{e}</Text>
                </Space>
            ) : '—',
        },
        {
            title: tr("ui.common.holat"),
            dataIndex: 'is_active',
            key: 'is_active',
            render: v => v
                ? <Tag color="green">{tr("ui.common.faol")}</Tag>
                : <Tag color="red">{tr("ui.common.faol_emas")}</Tag>,
        },
        {
            title: tr("ui.common.amallar"),
            key: 'actions',
            render: (_, r) => (
                <Space>
                    <Tooltip title={tr("ui.common.tahrirlash")}>
                        <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(r)}>
                           {tr("ui.common.tahrirlash")}
                        </Button>
                    </Tooltip>
                    <Popconfirm
                        title={tr("ui.schoolStaff.ni_ochirishni_tasdiqlaysizmi", { first_name: r.first_name, last_name: r.last_name })}
                        okText={tr("ui.common.ha_ochirish")}
                        cancelText={tr("ui.common.bekor")}
                        onConfirm={() => handleDelete(r.id)}
                    >
                        <Button size="small" danger icon={<DeleteOutlined />}>{tr("ui.common.ochirish")}</Button>
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <div style={{ padding: 24 }}>
            {/* Stats Row */}
            <Row gutter={16} style={{ marginBottom: 20 }}>
                <Col xs={24} sm={8}>
                    <Card>
                        <Statistic
                            title={<Text strong><TeamOutlined /> {tr("ui.schoolStaff.jami_xodimlar")}</Text>}
                            value={staff.length}
                            valueStyle={{ color: '#4F46E5', fontSize: 28 }}
                            suffix="kishi"
                        />
                    </Card>
                </Col>
                <Col xs={24} sm={8}>
                    <Card>
                        <Statistic
                            title={<Text strong><IdcardOutlined /> {tr("ui.common.oqituvchilar")}</Text>}
                            value={teacherCount}
                            valueStyle={{ color: '#52c41a', fontSize: 28 }}
                            suffix={tr("ui.common.ta")}
                        />
                    </Card>
                </Col>
                <Col xs={24} sm={8}>
                    <Card>
                        <Statistic
                            title={<Text strong><DollarOutlined /> {tr("ui.schoolStaff.boshqaruv_boshqa_xodimlar")}</Text>}
                            value={adminCount + otherCount}
                            valueStyle={{ color: '#722ed1', fontSize: 28 }}
                            suffix={tr("ui.common.ta")}
                        />
                    </Card>
                </Col>
            </Row>

            <Card>
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                    <div>
                        <Title level={4} style={{ marginBottom: 4 }}>
                            <TeamOutlined style={{ marginRight: 8, color: '#4F46E5' }} />
                           {tr("ui.schoolStaff.maktab_xodimlari")}
                        </Title>
                        <Text type="secondary">
                           {tr("ui.schoolStaff.oqituvchilar_direktorlar_moliyachilar_va_barcha")}
                        </Text>
                    </div>
                    <Button
                        type="primary"
                        size="large"
                        icon={<PlusOutlined />}
                        onClick={() => { setEditingId(null); form.resetFields(); setIsModalOpen(true); }}
                    >
                       {tr("ui.schoolStaff.yangi_xodim")}
                    </Button>
                </div>

                {/* Filters */}
                <Row gutter={12} style={{ marginBottom: 16 }}>
                    <Col xs={24} sm={14}>
                        <Search
                            placeholder={tr("ui.schoolStaff.ism_familiya_yoki_telefon_boyicha")}
                            allowClear
                            enterButton={<SearchOutlined />}
                            onSearch={setSearchText}
                            onChange={e => !e.target.value && setSearchText('')}
                        />
                    </Col>
                    <Col xs={24} sm={10}>
                        <Select
                            placeholder={tr("ui.schoolStaff.rol_boyicha_filtrlash")}
                            allowClear
                            style={{ width: '100%' }}
                            onChange={setRoleFilter}
                        >
                            <Option value={TEACHER_ROLES.join(',')}>{tr("ui.common.oqituvchilar")}</Option>
                            <Option value={ADMIN_ROLES.join(',')}>{tr("ui.schoolStaff.direktorlar_mu_dirlar")}</Option>
                            <Option value="staff">{tr("ui.schoolStaff.boshqa_xodimlar")}</Option>
                        </Select>
                    </Col>
                </Row>

                <Table
                    rowKey="id"
                    columns={columns}
                    dataSource={staff}
                    loading={loading}
                    locale={{ emptyText: tr("ui.schoolStaff.hali_xodimlar_qoshilmagan") }}
                    pagination={{
                        pageSize: 15,
                        showTotal: t => tr("ui.schoolStaff.jami_ta_xodim", { t }),
                    }}
                />
            </Card>

            {/* Add/Edit Modal */}
            <Modal
                title={editingId ? tr("ui.schoolStaff.xodim_malumotlarini_tahrirlash") : tr("ui.schoolStaff.yangi_xodim_qoshish")}
                open={isModalOpen}
                onCancel={() => { setIsModalOpen(false); form.resetFields(); setEditingId(null); }}
                onOk={() => form.submit()}
                okText={tr("ui.common.saqlash")}
                cancelText={tr("ui.common.bekor_qilish")}
                width={600}
            >
                <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ paddingTop: 12 }}>
                    <Row gutter={14}>
                        <Col span={12}>
                            <Form.Item name="first_name" label={tr("ui.common.ism")} rules={[{ required: true, message: tr("ui.common.ismni_kiriting") }]}>
                                <Input placeholder="Sarvar" prefix={<UserOutlined />} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="last_name" label={tr("ui.common.familiya")} rules={[{ required: true, message: tr("ui.schoolStaff.familiyani_kiriting") }]}>
                                <Input placeholder="Umarov" />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={14}>
                        <Col span={12}>
                            <Form.Item name="phone_number" label={tr("ui.common.telefon_raqami")} rules={[{ required: true, message: tr("ui.schoolStaff.telefon_kiriting") }]}>
                                <Input placeholder="+998901234567" prefix={<PhoneOutlined />} />
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item name="email" label="Email (ixtiyoriy)">
                                <Input placeholder="sarvar@maktab.uz" prefix={<MailOutlined />} />
                            </Form.Item>
                        </Col>
                    </Row>

                    <Row gutter={14}>
                        <Col span={12}>
                            <Form.Item
                                name="role"
                                label={tr("ui.schoolStaff.tizim_roli")}
                                rules={[{ required: true, message: tr("ui.schoolStaff.rolni_tanlang") }]}
                                extra={tr("ui.schoolStaff.oqituvchilar_dars_berish_imkoniyatiga_ega")}
                            >
                                <Select placeholder={tr("ui.schoolStaff.rolni_tanlang")}>
                                    {CREATABLE_ROLES.map(r => (
                                        <Option key={r.value} value={r.value}>{r.label}</Option>
                                    ))}
                                </Select>
                            </Form.Item>
                        </Col>
                        <Col span={12}>
                            <Form.Item
                                name="position"
                                label={tr("ui.schoolStaff.lavozim_nomi_ixtiyoriy")}
                                extra={tr("ui.schoolStaff.masalan_matematika_oqituvchisi_moliyachi")}
                            >
                                <Input placeholder={tr("ui.schoolStaff.masalan_biologiya_oqituvchisi")} prefix={<IdcardOutlined />} />
                            </Form.Item>
                        </Col>
                    </Row>

                    {!editingId && (
                        <div style={{
                            background: '#fffbe6',
                            border: '1px solid #ffe58f',
                            borderRadius: 8,
                            padding: '10px 14px',
                            marginBottom: 12,
                            fontSize: 13,
                        }}>
                           {tr("ui.schoolStaff.dastlabki_parol_sifatida")} <b>{tr("ui.schoolStaff.telefon_raqami_2")}</b> {tr("ui.schoolStaff.ishlatiladi_xodim_tizimga_kirgandan_keyin")}
                        </div>
                    )}
                </Form>
            </Modal>
        </div>
    );
}
