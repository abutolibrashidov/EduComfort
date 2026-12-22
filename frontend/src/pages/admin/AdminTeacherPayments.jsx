import React, { useState, useEffect } from 'react';
import {
    Card, Button, Table, Input, Modal, Form, Select, message,
    Space, Typography, DatePicker, InputNumber, Tabs, Row, Col,
    Divider, Avatar,
} from 'antd';
import { AnimatedStatistic as Statistic } from '../../components/panel/CountUp';
import {
    DollarCircleOutlined, UserOutlined, EditOutlined,
    EyeOutlined, RiseOutlined, FallOutlined, PlusOutlined,
} from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { AdminPage, B, Pill } from '../../components/AdminPage';
import { useTranslation } from 'react-i18next';

const { Text } = Typography;
const { Option } = Select;

const AdminTeacherPayments = () => {
    const { t: tr } = useTranslation();
    const [teachers, setTeachers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isPayModalVisible, setIsPayModalVisible] = useState(false);
    const [isViewModalVisible, setIsViewModalVisible] = useState(false);
    const [isEditModalVisible, setIsEditModalVisible] = useState(false);
    const [selectedTeacher, setSelectedTeacher] = useState(null);
    const [teacherSalaries, setTeacherSalaries] = useState([]);
    const [teacherStudentPayments, setTeacherStudentPayments] = useState([]);
    const [editingRecord, setEditingRecord] = useState(null);
    const [form] = Form.useForm();
    const [editForm] = Form.useForm();

    useEffect(() => { fetchTeachers(); }, []);

    const fetchTeachers = async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get('/admin/users');
            setTeachers(data.filter(u => u.role === 'teacher'));
        } catch { /* silent */ }
        finally { setLoading(false); }
    };

    const fetchTeacherDetails = async (teacherId) => {
        try {
            const [salRes, stuRes] = await Promise.all([
                axiosClient.get(`/payments/admin/teachers/${teacherId}/salaries`),
                axiosClient.get(`/payments/admin/teachers/${teacherId}/student-payments`),
            ]);
            setTeacherSalaries(salRes.data);
            setTeacherStudentPayments(stuRes.data);
        } catch { message.error(tr("ui.adminTeacherPayments.moliyaviy_malumotlar_yuklanmadi")); }
    };

    const viewTeacherDetails = (t) => {
        setSelectedTeacher(t); fetchTeacherDetails(t.id); setIsViewModalVisible(true);
    };

    const handlePaySalary = async (values) => {
        try {
            await axiosClient.post('/payments/teacher/salary', {
                teacher_id: values.teacher_id, amount: values.amount,
                payment_date: values.date.toISOString(), description: values.description,
            });
            message.success(tr("ui.adminTeacherPayments.maosh_tolovi_qayd_etildi"));
            setIsPayModalVisible(false); form.resetFields();
            if (selectedTeacher?.id === values.teacher_id) fetchTeacherDetails(selectedTeacher.id);
        } catch { message.error(tr("ui.adminTeacherPayments.tolov_amalga_oshmadi")); }
    };

    const handleEditAmount = async (values) => {
        try {
            await axiosClient.put(`/payments/admin/teacher-payment/${editingRecord.id}?amount=${values.amount}`);
            message.success(tr("ui.adminTeacherPayments.summa_yangilandi"));
            setIsEditModalVisible(false); fetchTeacherDetails(selectedTeacher.id);
        } catch { message.error(tr("ui.common.yangilab_bolmadi")); }
    };

    const totalSalary = teacherSalaries.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const totalStudentPayments = teacherStudentPayments.reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const profit = totalStudentPayments - totalSalary;

    const teachersColumns = [
        {
            title: tr("ui.common.oqituvchi"), key: 'name',
            render: (_, r) => (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar style={{ background: B.primary, fontWeight: 700 }}>
                        {r.first_name?.[0]?.toUpperCase()}
                    </Avatar>
                    <Text strong>{r.first_name} {r.last_name}</Text>
                </div>
            )
        },
        {
            title: tr("ui.common.amallar"), key: 'actions',
            render: (_, r) => (
                <Space>
                    <Button icon={<EyeOutlined />} onClick={() => viewTeacherDetails(r)}
                        style={{ borderColor: B.primary, color: B.primary }}>
                       {tr("ui.adminTeacherPayments.moliyaviy_malumotlar")}
                    </Button>
                    <Button type="primary" icon={<DollarCircleOutlined />}
                        style={{ background: B.primary, borderColor: B.primary }}
                        onClick={() => { form.setFieldsValue({ teacher_id: r.id }); setIsPayModalVisible(true); }}>
                       {tr("ui.adminTeacherPayments.maosh_tolash")}
                    </Button>
                </Space>
            )
        },
    ];

    const salaryColumns = [
        { title: tr("ui.common.sana"), dataIndex: 'payment_date', key: 'date', render: d => new Date(d).toLocaleDateString() },
        { title: tr("ui.common.izoh"), dataIndex: 'description', key: 'desc', ellipsis: true },
        { title: tr("ui.common.summa"), dataIndex: 'amount', key: 'amount', render: a => <Text strong style={{ color: B.primary }}>{Number(a).toLocaleString()} {tr("ui.common.som")}</Text> },
        {
            title: '', key: 'action', width: 50,
            render: (_, r) => (
                <Button type="text" size="small" icon={<EditOutlined />} style={{ color: B.primary }}
                    onClick={() => { setEditingRecord(r); editForm.setFieldsValue({ amount: r.amount }); setIsEditModalVisible(true); }} />
            )
        },
    ];

    const studentPaymentColumns = [
        { title: tr("ui.common.oquvchi"), dataIndex: 'student_name', key: 'student' },
        { title: tr("ui.common.sana"), dataIndex: 'payment_date', key: 'date', render: d => new Date(d).toLocaleDateString() },
        { title: tr("ui.common.summa"), dataIndex: 'amount', key: 'amount', render: a => <span style={{ color: B.primary, fontWeight: 600 }}>{Number(a).toLocaleString()} {tr("ui.common.som")}</span> },
    ];

    return (
        <AdminPage
            title={tr("ui.adminTeacherPayments.oqituvchi_tolovlari")}
            subtitle={tr("ui.adminTeacherPayments.oqituvchi_maoshlari_va_oquvchi_tolovlarini")}
        >
            <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
                <Table columns={teachersColumns} dataSource={teachers} rowKey="id" loading={loading}
                    scroll={{ x: 600 }}
                    pagination={{ pageSize: 10, showTotal: (t) => tr("ui.adminTeacherPayments.jami_ta_oqituvchi", { t }) }}
                />
            </Card>

            {/* Pay Salary Modal */}
            <Modal title={tr("ui.adminTeacherPayments.maosh_tolovini_qayd_etish")} open={isPayModalVisible}
                onCancel={() => setIsPayModalVisible(false)} footer={null}>
                <Form form={form} layout="vertical" onFinish={handlePaySalary} style={{ paddingTop: 12 }}>
                    <Form.Item name="teacher_id" hidden><Input /></Form.Item>
                    <Form.Item name="amount" label={tr("ui.common.summa_som")} rules={[{ required: true, message: tr("ui.common.summani_kiriting") }]}>
                        <InputNumber style={{ width: '100%' }} min={0}
                            formatter={v => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                            parser={v => v.replace(/\$\s?|(,*)/g, '')} />
                    </Form.Item>
                    <Form.Item name="date" label={tr("ui.adminTeacherPayments.tolov_sanasi")} rules={[{ required: true }]}>
                        <DatePicker style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="description" label={tr("ui.common.izoh")}>
                        <Input placeholder={tr("ui.adminTeacherPayments.fevral_2025_maoshi")} />
                    </Form.Item>
                    <Form.Item style={{ marginBottom: 0 }}>
                        <Button type="primary" htmlType="submit" block
                            style={{ background: B.primary, height: 42, fontWeight: 600 }}>
                           {tr("ui.common.qayd_etish")}
                        </Button>
                    </Form.Item>
                </Form>
            </Modal>

            {/* View Details Modal */}
            <Modal
                title={tr("ui.adminTeacherPayments.moliya", { v0: selectedTeacher?.first_name, v1: selectedTeacher?.last_name })}
                open={isViewModalVisible} onCancel={() => setIsViewModalVisible(false)}
                width={820} footer={[<Button key="close" onClick={() => setIsViewModalVisible(false)}>{tr("ui.common.yopish")}</Button>]}
            >
                <Row gutter={[16, 12]} style={{ marginBottom: 20 }}>
                    {[
                        { title: tr("ui.adminTeacherPayments.jami_maosh_xarajat"), value: totalSalary, color: '#991b1b', suffix: tr("ui.common.som_2") },
                        { title: tr("ui.adminTeacherPayments.oquvchi_tolovlari_kirim"), value: totalStudentPayments, color: '#065f46', suffix: tr("ui.common.som_2") },
                        { title: tr("ui.adminTeacherPayments.sof_foyda"), value: profit, color: profit >= 0 ? '#065f46' : '#991b1b', suffix: tr("ui.common.som_2"), icon: profit >= 0 ? <RiseOutlined /> : <FallOutlined /> },
                    ].map((s, i) => (
                        <Col xs={24} sm={8} key={i}>
                            <Card style={{ borderRadius: 10, textAlign: 'center', height: '100%' }}>
                                <Statistic title={s.title} value={s.value} suffix={s.suffix}
                                    valueStyle={{ color: s.color, fontSize: 20, fontWeight: 700 }}
                                    prefix={s.icon}
                                />
                            </Card>
                        </Col>
                    ))}
                </Row>
                <Divider />
                <Tabs defaultActiveKey="1" items={[
                    {
                        key: '1',
                        label: tr("ui.adminTeacherPayments.maosh_tarixi"),
                        children: <Table columns={salaryColumns} dataSource={teacherSalaries} rowKey="id" pagination={{ pageSize: 5 }} size="small" />
                    },
                    {
                        key: '2',
                        label: tr("ui.adminTeacherPayments.oquvchi_tolovlari"),
                        children: <Table columns={studentPaymentColumns} dataSource={teacherStudentPayments} rowKey="id" pagination={{ pageSize: 5 }} size="small" />
                    },
                ]} />
            </Modal>

            {/* Edit Amount Modal */}
            <Modal title={tr("ui.adminTeacherPayments.summani_tahrirlash")} open={isEditModalVisible}
                onCancel={() => setIsEditModalVisible(false)} footer={null}>
                <Form form={editForm} layout="vertical" onFinish={handleEditAmount} style={{ paddingTop: 12 }}>
                    <Form.Item name="amount" label={tr("ui.adminTeacherPayments.yangi_summa_som")} rules={[{ required: true }]}>
                        <InputNumber style={{ width: '100%' }} min={0}
                            formatter={v => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                            parser={v => v.replace(/\$\s?|(,*)/g, '')} />
                    </Form.Item>
                    <Form.Item style={{ marginBottom: 0 }}>
                        <Button type="primary" htmlType="submit" block style={{ background: B.primary }}>{tr("ui.common.saqlash")}</Button>
                    </Form.Item>
                </Form>
            </Modal>
        </AdminPage>
    );
};

export default AdminTeacherPayments;
