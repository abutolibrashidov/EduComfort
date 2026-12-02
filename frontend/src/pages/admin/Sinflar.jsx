/**
 * Sinflar.jsx — School Class Management Page
 *
 * This is a dedicated page for SCHOOL institutions to manage their classes (sinflar).
 * Unlike the learning center Groups page, sinflar:
 * - Don't have a single subject (they teach ALL subjects)
 * - Don't have IELTS levels
 * - Are linked to an academic year
 * - Have a homeroom teacher (sinfxona rahbari)
 * - Are identified by grade + section: "1-A", "5-B", etc.
 */
import React, { useState, useEffect } from 'react';
import {
    Table, Button, Space, Tag, Input, Select, Modal, Form,
    message, Card, Row, Col, Typography, Statistic, Avatar,
    Popconfirm, Tooltip, InputNumber,
} from 'antd';
import {
    PlusOutlined, EditOutlined, DeleteOutlined, SearchOutlined,
    UserOutlined, TeamOutlined, BookOutlined,
} from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { AdminPage, B, Pill, statusTagStyle } from '../../components/AdminPage';
import { useTranslation } from 'react-i18next';

const { Title, Text } = Typography;
const { Option } = Select;
const { Search } = Input;

export default function Sinflar() {
    const { t: tr } = useTranslation();
    const [sinflar, setSinflar] = useState([]);
    const [teachers, setTeachers] = useState([]);
    const [academicYears, setAcademicYears] = useState([]);
    const [loading, setLoading] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [selectedSinf, setSelectedSinf] = useState(null);
    const [studentsModalOpen, setStudentsModalOpen] = useState(false);
    const [sinfStudents, setSinfStudents] = useState([]);
    const [allStudents, setAllStudents] = useState([]);
    const [searchText, setSearchText] = useState('');
    const [form] = Form.useForm();
    const [studentForm] = Form.useForm();

    useEffect(() => {
        fetchSinflar();
        fetchTeachers();
        fetchAcademicYears();
        fetchAllStudents();
    }, [searchText]);

    const fetchSinflar = async () => {
        setLoading(true);
        try {
            const params = { skip: 0, limit: 500 };
            if (searchText) params.search = searchText;
            const { data } = await axiosClient.get('/school_classes/', { params });
            setSinflar(data);
        } catch {
            message.error(tr("ui.sinflar.sinflarni_yuklashda_xatolik"));
        } finally {
            setLoading(false);
        }
    };

    const fetchTeachers = async () => {
        try {
            const { data } = await axiosClient.get('/admin/users/', { params: { role: 'teacher', limit: 200 } });
            setTeachers(data);
        } catch { }
    };

    const fetchAcademicYears = async () => {
        try {
            const { data } = await axiosClient.get('/academic-years/');
            setAcademicYears(data);
        } catch { }
    };

    const fetchAllStudents = async () => {
        try {
            const { data } = await axiosClient.get('/admin/users/', { params: { limit: 1000 } });
            setAllStudents(data.filter(u => u.role === 'student'));
        } catch { }
    };

    const fetchSinfStudents = async (id) => {
        try {
            const { data } = await axiosClient.get(`/school_classes/${id}/students`);
            setSinfStudents(data);
        } catch {
            message.error(tr("ui.sinflar.sinf_oquvchilari_yuklanmadi"));
        }
    };

    const handleSubmit = async (values) => {
        const payload = {
            name: values.name,
            homeroom_teacher_id: values.homeroom_teacher_id || null,
            academic_year_id: values.academic_year_id || null,
            grade_level_id: values.grade_level_id || null, // Needed for the API
            max_students: values.max_students || 30,
            status: 'active',
        };
        try {
            if (editingId) {
                await axiosClient.put(`/school_classes/${editingId}`, payload);
                message.success(tr("ui.sinflar.sinf_malumotlari_yangilandi"));
            } else {
                await axiosClient.post('/school_classes/', payload);
                message.success(tr("ui.common.sinf_muvaffaqiyatli_yaratildi"));
            }
            setIsModalOpen(false);
            form.resetFields();
            setEditingId(null);
            fetchSinflar();
        } catch (e) {
            message.error(e.response?.data?.detail || tr("ui.common.saqlashda_xato_yuz_berdi"));
        }
    };

    const handleEdit = (sinf) => {
        setEditingId(sinf.id);
        form.setFieldsValue({
            name: sinf.name,
            homeroom_teacher_id: sinf.homeroom_teacher_id,
            academic_year_id: sinf.academic_year_id,
            grade_level_id: sinf.grade_level_id,
            max_students: sinf.max_students,
        });
        setIsModalOpen(true);
    };

    const handleDelete = (sinf) => {
        Modal.confirm({
            title: tr("ui.sinflar.sinfni_ochirish"),
            content: tr("ui.sinflar.sinfini_ochirmoqchimisiz_barcha_bogliq_malumotlar", { name: sinf.name }),
            okText: tr("ui.common.ha_ochirish"),
            okType: 'danger',
            cancelText: tr("ui.common.bekor_qilish"),
            onOk: async () => {
                try {
                    await axiosClient.delete(`/school_classes/${sinf.id}`);
                    message.success(tr("ui.common.sinf_ochirildi"));
                    fetchSinflar();
                } catch {
                    message.error(tr("ui.common.ochirib_bolmadi"));
                }
            },
        });
    };

    const handleAddStudent = async (values) => {
        try {
            await axiosClient.post(`/school_classes/${selectedSinf.id}/students`, values);
            message.success(tr("ui.sinflar.oquvchi_sinfga_qoshildi"));
            studentForm.resetFields();
            fetchSinfStudents(selectedSinf.id);
            fetchSinflar();
        } catch (e) {
            message.error(e.response?.data?.detail || tr("ui.common.qoshib_bolmadi"));
        }
    };

    const handleRemoveStudent = async (studentId) => {
        try {
            await axiosClient.delete(`/school_classes/${selectedSinf.id}/students/${studentId}`);
            message.success(tr("ui.sinflar.oquvchi_sinfdan_chiqarildi"));
            fetchSinfStudents(selectedSinf.id);
            fetchSinflar();
        } catch {
            message.error(tr("ui.common.chiqarib_bolmadi"));
        }
    };

    // Stats
    const activeCount = sinflar.filter(s => s.status === 'active').length;
    const totalStudents = sinflar.reduce((sum, s) => sum + (s.current_students || 0), 0);

    const columns = [
        {
            title: tr("ui.common.sinf"),
            dataIndex: 'name',
            key: 'name',
            width: 90,
            render: (n) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Avatar style={{ background: '#4F46E5', fontWeight: 700, minWidth: 32 }}>{n?.charAt(0)}</Avatar>
                    <Text strong style={{ fontSize: 15 }}>{n}</Text>
                </div>
            ),
        },
        {
            title: tr("ui.sinflar.sinfxona_rahbari"),
            dataIndex: 'teacher',
            key: 'teacher',
            width: 160,
            ellipsis: { showTitle: false },
            render: (t) => t
                ? (
                    <Tooltip title={`${t.first_name} ${t.last_name}`}>
                        <Space style={{ flexWrap: 'nowrap' }}>
                            <UserOutlined style={{ color: '#4F46E5', flexShrink: 0 }} />
                            <span style={{ whiteSpace: 'nowrap' }}>{t.first_name} {t.last_name}</span>
                        </Space>
                    </Tooltip>
                )
                : <Tag color="orange">{tr("ui.sinflar.tayinlanmagan")}</Tag>,
        },
        {
            title: tr("ui.sinflar.oquv_yili"),
            dataIndex: 'academic_year_id',
            key: 'academic_year',
            width: 130,
            render: (ayId) => {
                const ay = academicYears.find(a => a.id === ayId);
                return ay ? <Tag color="blue">{ay.name}</Tag> : <Text type="secondary">—</Text>;
            },
        },
        {
            title: tr("ui.common.oquvchilar"),
            key: 'students',
            width: 110,
            render: (_, r) => {
                const full = r.current_students >= r.max_students;
                return (
                    <Pill
                        bg={full ? '#fee2e2' : '#d1fae5'}
                        color={full ? '#991b1b' : '#065f46'}
                    >
                        {r.current_students}/{r.max_students} {tr("ui.common.ta")}
                    </Pill>
                );
            },
        },
        {
            title: tr("ui.common.holat"),
            dataIndex: 'status',
            key: 'status',
            width: 100,
            render: (s) => {
                const st = statusTagStyle(s);
                return <Pill bg={st.bg} color={st.color}>{st.label}</Pill>;
            },
        },
        {
            title: tr("ui.common.amallar"),
            key: 'actions',
            width: 220,
            render: (_, r) => (
                <Space size={4}>
                    <Tooltip title={tr("ui.common.tolovlar")}>
                        <Button
                            size="small"
                            type="primary"
                            icon={<BookOutlined />}
                            onClick={() => window.location.href = `/admin/sinf-payments/${r.id}`}
                        >
                           {tr("ui.common.tolovlar")}
                        </Button>
                    </Tooltip>
                    <Tooltip title={tr("ui.common.oquvchilar")}>
                        <Button
                            size="small"
                            ghost
                            type="primary"
                            icon={<TeamOutlined />}
                            onClick={() => {
                                setSelectedSinf(r);
                                fetchSinfStudents(r.id);
                                setStudentsModalOpen(true);
                            }}
                        />
                    </Tooltip>
                    <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(r)} />
                    <Button size="small" danger icon={<DeleteOutlined />} onClick={() => handleDelete(r)} />
                </Space>
            ),
        },
    ];

    return (
        <AdminPage
            title={tr("ui.common.sinflar")}
            subtitle={tr("ui.sinflar.maktab_sinflarini_boshqaring_sinfxona_rahbarlari")}
            extra={
                <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    size="large"
                    style={{ background: B.primary, borderColor: B.primary, borderRadius: 8, fontWeight: 600 }}
                    onClick={() => { setEditingId(null); form.resetFields(); setIsModalOpen(true); }}
                >
                   {tr("ui.common.sinf_yaratish")}
                </Button>
            }
        >
            {/* Stats */}
            <Row gutter={16} style={{ marginBottom: 16 }}>
                <Col xs={24} sm={8}>
                    <Card style={{ borderRadius: 12 }}>
                        <Statistic
                            title={tr("ui.sinflar.jami_sinflar")}
                            value={sinflar.length}
                            suffix={tr("ui.common.ta")}
                            styles={{ content: { color: '#4F46E5', fontSize: 26 } }}
                        />
                    </Card>
                </Col>
                <Col xs={24} sm={8}>
                    <Card style={{ borderRadius: 12 }}>
                        <Statistic
                            title={tr("ui.sinflar.faol_sinflar")}
                            value={activeCount}
                            suffix={tr("ui.common.ta")}
                            styles={{ content: { color: '#52c41a', fontSize: 26 } }}
                        />
                    </Card>
                </Col>
                <Col xs={24} sm={8}>
                    <Card style={{ borderRadius: 12 }}>
                        <Statistic
                            title={tr("ui.sinflar.jami_oquvchilar")}
                            value={totalStudents}
                            suffix={tr("ui.common.ta")}
                            styles={{ content: { color: '#722ed1', fontSize: 26 } }}
                        />
                    </Card>
                </Col>
            </Row>

            {/* Search */}
            <Card style={{ marginBottom: 14, borderRadius: 12, border: `1px solid ${B.border}` }}>
                <Row gutter={12}>
                    <Col xs={24} sm={12}>
                        <Search
                            placeholder={tr("ui.sinflar.sinf_qidirish_1_a_5")}
                            allowClear
                            enterButton={<SearchOutlined />}
                            onSearch={setSearchText}
                            onChange={(e) => !e.target.value && setSearchText('')}
                        />
                    </Col>
                </Row>
            </Card>

            {/* Table */}
            <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
                <Table
                    columns={columns}
                    dataSource={sinflar}
                    rowKey="id"
                    loading={loading}
                    locale={{ emptyText: tr("ui.sinflar.hali_sinflar_yaratilmagan_yuqoridagi_tugmani") }}
                    pagination={{
                        pageSize: 15,
                        showSizeChanger: true,
                        showTotal: (t) => tr("ui.sinflar.jami_ta_sinf", { t }),
                    }}
                />
            </Card>

            {/* ── Create / Edit Modal ── */}
            <Modal
                title={editingId ? tr("ui.common.sinfni_tahrirlash") : tr("ui.sinflar.yangi_sinf_yaratish")}
                open={isModalOpen}
                onCancel={() => { setIsModalOpen(false); form.resetFields(); setEditingId(null); }}
                onOk={() => form.submit()}
                okText={tr("ui.common.saqlash")}
                cancelText={tr("ui.common.bekor_qilish")}
                width={540}
            >
                <Form form={form} layout="vertical" onFinish={handleSubmit} style={{ paddingTop: 12 }}>
                    <Form.Item
                        name="name"
                        label={tr("ui.common.sinf_nomi")}
                        rules={[{ required: true, message: tr("ui.common.sinf_nomini_kiriting") }]}
                        extra="Masalan: 1-A, 2-B, 5-V, 11-D"
                    >
                        <Input
                            placeholder="1-A"
                            size="large"
                            style={{ fontWeight: 700, fontSize: 18 }}
                        />
                    </Form.Item>

                    <Form.Item
                        name="teacher_id"
                        label={tr("ui.sinflar.sinfxona_rahbari_sinf_oqituvchisi")}
                        extra={tr("ui.sinflar.sinfxona_rahbari_ushbu_sinf_uchun")}
                    >
                        <Select
                            placeholder={tr("ui.common.oqituvchi_tanlang")}
                            showSearch
                            allowClear
                            filterOption={(inp, opt) =>
                                opt.children.toLowerCase().includes(inp.toLowerCase())
                            }
                        >
                            {teachers.map(t => (
                                <Option key={t.id} value={t.id}>
                                    {t.first_name} {t.last_name}
                                </Option>
                            ))}
                        </Select>
                    </Form.Item>

                    <Form.Item
                        name="academic_year_id"
                        label={tr("ui.sinflar.oquv_yili")}
                        extra={tr("ui.sinflar.bu_sinf_qaysi_oquv_yiliga")}
                    >
                        <Select placeholder={tr("ui.sinflar.oquv_yilini_tanlang")} allowClear>
                            {academicYears.map(ay => (
                                <Option key={ay.id} value={ay.id}>
                                    {ay.name} {ay.is_active && <Tag color="green" style={{ marginLeft: 6 }}>{tr("ui.sinflar.joriy")}</Tag>}
                                </Option>
                            ))}
                        </Select>
                    </Form.Item>

                    <Form.Item
                        name="max_students"
                        label={tr("ui.sinflar.sinfdagi_oquvchilar_soni_maksimal")}
                        initialValue={30}
                    >
                        <Space.Compact style={{ width: '100%' }}>
                            <InputNumber min={5} max={60} style={{ flex: 1 }} />
                            <div style={{ background: '#fafafa', border: '1px solid #d9d9d9', borderLeft: 0, padding: '0 11px', lineHeight: '30px', color: 'rgba(0, 0, 0, 0.45)' }}>{tr("ui.common.ta_oquvchi")}</div>
                        </Space.Compact>
                    </Form.Item>
                </Form>
            </Modal>

            {/* ── Students Management Modal ── */}
            <Modal
                title={tr("ui.sinflar.sinfi_oquvchilarni_boshqarish", { v0: selectedSinf?.name })}
                open={studentsModalOpen}
                onCancel={() => setStudentsModalOpen(false)}
                footer={null}
                width={750}
            >
                {/* Add student */}
                <Card
                    title={<><PlusOutlined /> {tr("ui.common.oquvchi_qoshish")}</>}
                    size="small"
                    style={{ marginBottom: 16, borderRadius: 10, background: '#f8faff' }}
                >
                    <Form form={studentForm} layout="inline" onFinish={handleAddStudent}>
                        <Form.Item name="student_id" rules={[{ required: true }]} style={{ flex: 1 }}>
                            <Select
                                showSearch
                                placeholder={tr("ui.sinflar.oquvchi_tanlang_yoki_qidiring")}
                                filterOption={(inp, opt) => opt.children.toLowerCase().includes(inp.toLowerCase())}
                                style={{ minWidth: 320 }}
                            >
                                {allStudents
                                    .filter(s => !sinfStudents.some(gs => gs.id === s.id))
                                    .map(s => (
                                        <Option key={s.id} value={s.id}>
                                            {s.first_name} {s.last_name} ({s.phone_number})
                                        </Option>
                                    ))
                                }
                            </Select>
                        </Form.Item>
                        <Form.Item>
                            <Button type="primary" htmlType="submit" icon={<PlusOutlined />}>
                               {tr("ui.common.qoshish")}
                            </Button>
                        </Form.Item>
                    </Form>
                </Card>

                {/* Current students list */}
                <Table
                    dataSource={sinfStudents}
                    rowKey="id"
                    pagination={false}
                    size="small"
                    locale={{ emptyText: tr("ui.sinflar.bu_sinfda_hali_oquvchilar_yoq") }}
                    columns={[
                        {
                            title: tr("ui.common.oquvchi"),
                            key: 'name',
                            render: (_, r) => (
                                <Space>
                                    <Avatar size="small" style={{ background: '#4F46E5' }}>
                                        {r.first_name?.[0]}
                                    </Avatar>
                                    <Text strong>{r.first_name} {r.last_name}</Text>
                                </Space>
                            ),
                        },
                        { title: tr("ui.common.telefon"), dataIndex: 'phone_number', key: 'phone' },
                        {
                            title: '',
                            key: 'action',
                            render: (_, r) => (
                                <Popconfirm
                                    title={tr("ui.sinflar.oquvchini_sinfdan_chiqarish")}
                                    okText={tr("ui.common.ha")}
                                    cancelText={tr("ui.common.yoq")}
                                    onConfirm={() => handleRemoveStudent(r.id)}
                                >
                                    <Button size="small" danger type="text" icon={<DeleteOutlined />}>
                                       {tr("ui.common.chiqarish")}
                                    </Button>
                                </Popconfirm>
                            ),
                        },
                    ]}
                />
            </Modal>
        </AdminPage>
    );
}
