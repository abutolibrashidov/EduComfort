import React, { useState, useEffect } from 'react';
import { Card, Table, Button, Modal, Form, Input, Select, message, Popconfirm, Empty, Typography } from 'antd';
import { PlusOutlined, DeleteOutlined, SendOutlined, SoundOutlined } from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { AdminPage, B, Pill } from '../../components/AdminPage';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

const { Text } = Typography;
const { TextArea } = Input;
const { Option } = Select;

const audienceMap = {
    all: { get label() { return i18n.t("ui.adminAnnouncements.barcha"); }, bg: '#dbeafe', color: '#1e40af' },
    teachers: { get label() { return i18n.t("ui.common.oqituvchilar"); }, bg: '#d1fae5', color: '#065f46' },
    students: { get label() { return i18n.t("ui.common.oquvchilar"); }, bg: '#e0f2fe', color: '#0369a1' },
};

const AdminAnnouncements = () => {
    const { t: tr } = useTranslation();
    const [announcements, setAnnouncements] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isModalVisible, setIsModalVisible] = useState(false);
    const [form] = Form.useForm();

    useEffect(() => { fetchAnnouncements(); }, []);

    const fetchAnnouncements = async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get('/announcements/');
            setAnnouncements(data);
        } catch { message.error(tr("ui.adminAnnouncements.elonlarni_yuklashda_xatolik")); }
        finally { setLoading(false); }
    };

    const handleCreate = async (values) => {
        try {
            await axiosClient.post('/announcements/', { title: values.title, content: values.content, target_audience: values.target });
            message.success(tr("ui.adminAnnouncements.elon_joylashtirildi"));
            setIsModalVisible(false); form.resetFields(); fetchAnnouncements();
        } catch { message.error(tr("ui.adminAnnouncements.elon_joylashtirib_bolmadi")); }
    };

    const handleDelete = async (id) => {
        try { await axiosClient.delete(`/announcements/${id}`); message.success(tr("ui.common.ochirildi")); fetchAnnouncements(); }
        catch { message.error(tr("ui.common.ochirib_bolmadi")); }
    };

    const columns = [
        {
            title: tr("ui.adminAnnouncements.sarlavha"), dataIndex: 'title', key: 'title',
            render: (t) => <Text strong style={{ fontSize: 14 }}>{t}</Text>,
        },
        {
            title: tr("ui.adminAnnouncements.muallif"), dataIndex: 'author_name', key: 'author',
            render: (t) => <Pill bg="#dbeafe" color={B.deep}>{t}</Pill>,
        },
        {
            title: tr("ui.adminAnnouncements.koruvchi"), dataIndex: 'target_audience', key: 'target',
            render: (v) => {
                const s = audienceMap[v] || { label: v || tr("ui.adminAnnouncements.barcha"), bg: '#f1f5f9', color: '#475569' };
                return <Pill bg={s.bg} color={s.color}>{s.label}</Pill>;
            },
        },
        {
            title: tr("ui.adminAnnouncements.matn"), dataIndex: 'content', key: 'content', ellipsis: true,
            render: (t) => <span style={{ color: '#64748b', fontSize: 13 }}>{t}</span>,
        },
        {
            title: tr("ui.common.sana"), dataIndex: 'created_at', key: 'date',
            render: (d) => <span style={{ fontSize: 12, color: '#94a3b8' }}>{new Date(d).toLocaleDateString()}</span>,
        },
        {
            title: '', key: 'action', width: 60,
            // Platform-wide announcements (no institution) belong to the platform owner
            render: (_, rec) => rec.institution_id == null ? null : (
                <Popconfirm title={tr("ui.common.ochirilsinmi")} onConfirm={() => handleDelete(rec.id)} okText={tr("ui.common.ha")} cancelText={tr("ui.common.yoq")}>
                    <Button size="small" danger type="text" icon={<DeleteOutlined />} />
                </Popconfirm>
            ),
        },
    ];

    return (
        <AdminPage
            title={tr("ui.common.elonlar")}
            subtitle={tr("ui.adminAnnouncements.tizim_boyicha_xabar_tarqatish")}
            extra={
                <Button type="primary" icon={<PlusOutlined />} size="large" onClick={() => setIsModalVisible(true)}
                    style={{ background: B.primary, borderColor: B.primary, borderRadius: 8, fontWeight: 600 }}>
                   {tr("ui.adminAnnouncements.yangi_elon")}
                </Button>
            }
        >
            <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
                <Table
                    columns={columns} dataSource={announcements} rowKey="id" loading={loading}
                    locale={{ emptyText: <Empty description={tr("ui.adminAnnouncements.elonlar_yoq")} /> }}
                    pagination={{ pageSize: 10, showTotal: (t) => tr("ui.adminAnnouncements.jami_ta_elon", { t }) }}
                    scroll={{ x: 600 }}
                />
            </Card>

            <Modal
                title={<><SoundOutlined style={{ color: B.primary }} /> {tr("ui.adminAnnouncements.yangi_elon")}</>}
                open={isModalVisible} onCancel={() => setIsModalVisible(false)}
                footer={null} width={480}
            >
                <Form form={form} layout="vertical" onFinish={handleCreate} style={{ paddingTop: 12 }}>
                    <Form.Item name="title" label={tr("ui.adminAnnouncements.sarlavha")} rules={[{ required: true, message: tr("ui.adminAnnouncements.sarlavhani_kiriting") }]}>
                        <Input placeholder={tr("ui.adminAnnouncements.elon_sarlavhasi")} />
                    </Form.Item>
                    <Form.Item name="target" label={tr("ui.adminAnnouncements.kimga")} initialValue="all">
                        <Select>
                            <Option value="all">{tr("ui.adminAnnouncements.barcha_foydalanuvchilar")}</Option>
                            <Option value="teachers">{tr("ui.adminAnnouncements.faqat_oqituvchilar")}</Option>
                            <Option value="students">{tr("ui.adminAnnouncements.faqat_oquvchilar")}</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item name="content" label={tr("ui.adminAnnouncements.xabar_matni")} rules={[{ required: true, message: tr("ui.adminAnnouncements.matnni_kiriting") }]}>
                        <TextArea rows={5} placeholder={tr("ui.adminAnnouncements.xabar_matnini_kiriting")} />
                    </Form.Item>
                    <Form.Item style={{ marginBottom: 0 }}>
                        <Button type="primary" htmlType="submit" icon={<SendOutlined />} block
                            style={{ background: B.primary, borderColor: B.primary, height: 42, fontWeight: 600 }}>
                           {tr("ui.adminAnnouncements.joylash")}
                        </Button>
                    </Form.Item>
                </Form>
            </Modal>
        </AdminPage>
    );
};

export default AdminAnnouncements;
