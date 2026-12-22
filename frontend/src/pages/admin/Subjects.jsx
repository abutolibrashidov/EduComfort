import React, { useState, useEffect } from 'react';
import { Card, Table, Button, Modal, Form, Input, ColorPicker, Space, message, Popconfirm } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { AdminPage, B, Pill } from '../../components/AdminPage';
import { useTranslation } from 'react-i18next';

const { TextArea } = Input;

export default function Subjects() {
    const { t } = useTranslation();
    const { t: tr } = useTranslation();
    const [subjects, setSubjects] = useState([]);
    const [loading, setLoading] = useState(false);
    const [modalVisible, setModalVisible] = useState(false);
    const [editingSubject, setEditingSubject] = useState(null);
    const [form] = Form.useForm();

    useEffect(() => { fetchSubjects(); }, []);

    const fetchSubjects = async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get('/subjects/');
            setSubjects(data);
        } catch { message.error(tr("ui.subjects.fanlarni_yuklashda_xatolik")); }
        finally { setLoading(false); }
    };

    const openCreate = () => { setEditingSubject(null); form.resetFields(); setModalVisible(true); };

    const openEdit = (s) => {
        setEditingSubject(s);
        form.setFieldsValue({ name: s.name, name_uz: s.name_uz, name_ru: s.name_ru, code: s.code, description: s.description, color: /^#[0-9a-f]{3,8}$/i.test(s.color || '') ? s.color : B.primaryHex });
        setModalVisible(true);
    };

    const handleSubmit = async (values) => {
        try {
            const payload = { ...values };
            if (payload.color && typeof payload.color === 'object') {
                payload.color = payload.color.toHexString?.() || B.primaryHex;
            }
            if (!/^#[0-9a-f]{3,8}$/i.test(payload.color || '')) payload.color = B.primaryHex;
            if (editingSubject) {
                await axiosClient.put(`/subjects/${editingSubject.id}`, payload);
                message.success(tr("ui.subjects.fan_yangilandi"));
            } else {
                await axiosClient.post('/subjects/', payload);
                message.success(tr("ui.subjects.fan_yaratildi"));
            }
            setModalVisible(false); form.resetFields(); fetchSubjects();
        } catch (e) {
            const detail = e.response?.data?.detail;
            message.error(Array.isArray(detail) ? detail.map((d) => d.msg).join('; ') : typeof detail === 'string' ? detail : tr("ui.subjects.saqlashda_xatolik"));
        }
    };

    const handleDelete = async (id) => {
        try { await axiosClient.delete(`/subjects/${id}`); message.success(tr("ui.common.ochirildi")); fetchSubjects(); }
        catch { message.error(tr("ui.common.ochirib_bolmadi")); }
    };

    const columns = [
        {
            title: tr("ui.common.kod"), dataIndex: 'code', key: 'code', width: 90,
            render: (c) => c ? <Pill bg="#dbeafe" color={B.deep}>{c}</Pill> : <span style={{ color: '#cbd5e1' }}>—</span>,
        },
        {
            title: tr("ui.subjects.nomi_ingliz"), dataIndex: 'name', key: 'name',
            render: (n) => <span style={{ fontWeight: 600 }}>{n}</span>,
        },
        { title: tr("ui.subjects.ozbek"), dataIndex: 'name_uz', key: 'name_uz', render: (n) => n || <span style={{ color: '#cbd5e1' }}>—</span> },
        { title: tr("ui.subjects.rus"), dataIndex: 'name_ru', key: 'name_ru', render: (n) => n || <span style={{ color: '#cbd5e1' }}>—</span> },
        {
            title: tr("ui.subjects.rang"), dataIndex: 'color', key: 'color', width: 70,
            render: (c) => <div style={{ width: 34, height: 20, borderRadius: 6, background: c || B.primary, border: '1px solid rgba(0,0,0,0.1)' }} />,
        },
        {
            title: tr("ui.common.amallar"), key: 'actions', width: 100,
            render: (_, rec) => (
                <Space>
                    <Button type="text" size="small" icon={<EditOutlined />} style={{ color: B.primary }} onClick={() => openEdit(rec)} />
                    <Popconfirm title={tr("ui.common.ochirilsinmi")} onConfirm={() => handleDelete(rec.id)} okText={tr("ui.common.ha")} cancelText={tr("ui.common.yoq")}>
                        <Button type="text" size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <AdminPage
            title={tr("ui.subjects.fanlar")}
            subtitle={tr("ui.subjects.oquv_fanlarini_boshqarish_va_sozlash")}
            extra={
                <Button type="primary" icon={<PlusOutlined />} size="large" onClick={openCreate}
                    style={{ background: B.primary, borderColor: B.primary, borderRadius: 8, fontWeight: 600 }}>
                   {tr("ui.subjects.fan_qoshish")}
                </Button>
            }
        >
            <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
                <Table columns={columns} dataSource={subjects} rowKey="id" loading={loading}
                    pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (t) => tr("ui.subjects.jami_ta_fan", { t }) }}
                    scroll={{ x: 600 }}
                />
            </Card>

            <Modal
                title={editingSubject ? tr("ui.subjects.fanni_tahrirlash") : tr("ui.subjects.yangi_fan")}
                open={modalVisible} onCancel={() => { setModalVisible(false); form.resetFields(); }}
                footer={null} width={540}
            >
                <Form form={form} layout="vertical" onFinish={handleSubmit}
                    initialValues={{ color: B.primaryHex }} style={{ paddingTop: 12 }}>
                    <Form.Item label={tr("ui.subjects.fan_kodi")} name="code">
                        <Input placeholder="MATH, ENG, IELTS..." />
                    </Form.Item>
                    <Form.Item label={tr("ui.subjects.ozbek_nomi")} name="name_uz" rules={[{ required: true, whitespace: true, message: tr("ui.subjects.nom_kiriting") }]}>
                        <Input placeholder={tr("ui.subjects.matematika")} />
                    </Form.Item>
                    <Form.Item label={tr("ui.subjects.nomi_ingliz_ixtiyoriy")} name="name">
                        <Input placeholder={t("ui.subjects.name_ph")} />
                    </Form.Item>
                    <Form.Item label={tr("ui.subjects.rus_nomi")} name="name_ru">
                        <Input placeholder="Математика" />
                    </Form.Item>
                    <Form.Item label={tr("ui.subjects.tavsif")} name="description">
                        <TextArea rows={3} placeholder={tr("ui.subjects.fan_haqida_qisqacha")} />
                    </Form.Item>
                    <Form.Item label={tr("ui.subjects.rang")} name="color">
                        <ColorPicker showText />
                    </Form.Item>
                    <Form.Item style={{ marginBottom: 0 }}>
                        <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
                            <Button onClick={() => setModalVisible(false)}>{tr("ui.common.bekor_qilish")}</Button>
                            <Button type="primary" htmlType="submit" style={{ background: B.primary }}>
                                {editingSubject ? tr("ui.common.saqlash") : tr("ui.common.yaratish")}
                            </Button>
                        </Space>
                    </Form.Item>
                </Form>
            </Modal>
        </AdminPage>
    );
}
