import React, { useEffect, useState } from 'react';
import { Table, Button, Modal, Form, Input, DatePicker, Switch, message, Tag, Popconfirm, Space, Typography, Card } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, CalendarOutlined } from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';

const { Title, Text } = Typography;

const AcademicYears = () => {
    const { t } = useTranslation();
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(false);
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form] = Form.useForm();

    const fetchYears = async () => {
        setLoading(true);
        try {
            const { data: res } = await axiosClient.get('/academic-years/');
            setData(res);
        } catch {
            message.error(t("ui.academicYears.oquv_yillarini_yuklashda_xato"));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchYears(); }, []);

    const handleSubmit = async (values) => {
        const payload = {
            name: values.name,
            start_date: values.start_date.format('YYYY-MM-DD'),
            end_date: values.end_date.format('YYYY-MM-DD'),
            is_active: values.is_active ?? false,
        };
        try {
            if (editingId) {
                await axiosClient.put(`/academic-years/${editingId}`, payload);
                message.success(t("ui.academicYears.oquv_yili_yangilandi"));
            } else {
                await axiosClient.post('/academic-years/', payload);
                message.success(t("ui.academicYears.oquv_yili_muvaffaqiyatli_yaratildi"));
            }
            setModalOpen(false);
            form.resetFields();
            setEditingId(null);
            fetchYears();
        } catch {
            message.error(t("ui.common.saqlashda_xato_yuz_berdi"));
        }
    };

    const handleEdit = (record) => {
        setEditingId(record.id);
        form.setFieldsValue({
            name: record.name,
            start_date: dayjs(record.start_date),
            end_date: dayjs(record.end_date),
            is_active: record.is_active,
        });
        setModalOpen(true);
    };

    const handleDelete = async (id) => {
        try {
            await axiosClient.delete(`/academic-years/${id}`);
            message.success(t("ui.academicYears.oquv_yili_ochirildi"));
            fetchYears();
        } catch {
            message.error(t("ui.common.ochirishda_xato"));
        }
    };

    const columns = [
        {
            title: t("ui.academicYears.nom"),
            dataIndex: 'name',
            key: 'name',
            render: name => <Text strong style={{ fontSize: 15 }}>{name}</Text>,
        },
        {
            title: t("ui.academicYears.boshlanish_sanasi"),
            dataIndex: 'start_date',
            key: 'start_date',
        },
        {
            title: t("ui.academicYears.tugash_sanasi"),
            dataIndex: 'end_date',
            key: 'end_date',
        },
        {
            title: t("ui.common.holat"),
            dataIndex: 'is_active',
            key: 'is_active',
            render: v => v
                ? <Tag color="green">{t("ui.academicYears.faol_oquv_yili")}</Tag>
                : <Tag color="default">{t("ui.academicYears.tugagan")}</Tag>
        },
        {
            title: t("ui.common.amallar"),
            key: 'actions',
            render: (_, rec) => (
                <Space>
                    <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(rec)}>
                       {t("ui.common.tahrirlash")}
                    </Button>
                    <Popconfirm
                        title={t("ui.academicYears.oquv_yilini_ochirishni_tasdiqlaysizmi")}
                        okText={t("ui.common.ha_ochirish")}
                        cancelText={t("ui.common.bekor_qilish")}
                        onConfirm={() => handleDelete(rec.id)}
                    >
                        <Button size="small" danger icon={<DeleteOutlined />}>{t("ui.common.ochirish")}</Button>
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <div style={{ padding: 24 }}>
            <Card>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                    <div>
                        <Title level={4} style={{ marginBottom: 4 }}>
                            <CalendarOutlined style={{ marginRight: 8, color: '#4F46E5' }} />
                           {t("ui.academicYears.oquv_yillari")}
                        </Title>
                        <Text type="secondary">{t("ui.academicYears.maktabning_barcha_oquv_yillarini_boshqaring")}</Text>
                    </div>
                    <Button
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={() => { setEditingId(null); form.resetFields(); setModalOpen(true); }}
                    >
                       {t("ui.academicYears.yangi_oquv_yili")}
                    </Button>
                </div>
                <Table
                    rowKey="id"
                    columns={columns}
                    dataSource={data}
                    loading={loading}
                    locale={{ emptyText: t("ui.academicYears.hali_oquv_yillari_qoshilmagan") }}
                    rowClassName={rec => rec.is_active ? 'ant-table-row-selected' : ''}
                />
            </Card>

            <Modal
                title={editingId ? t("ui.academicYears.oquv_yilini_tahrirlash") : t("ui.academicYears.yangi_oquv_yili_qoshish")}
                open={modalOpen}
                onCancel={() => setModalOpen(false)}
                onOk={() => form.submit()}
                okText={t("ui.common.saqlash")}
                cancelText={t("ui.common.bekor_qilish")}
            >
                <Form form={form} layout="vertical" onFinish={handleSubmit}>
                    <Form.Item
                        name="name"
                        label={t("ui.academicYears.oquv_yili_nomi")}
                        rules={[{ required: true, message: t("ui.academicYears.nom_kiritish_majburiy") }]}
                    >
                        <Input placeholder={t("ui.academicYears.masalan_2024_2025")} />
                    </Form.Item>
                    <Form.Item
                        name="start_date"
                        label={t("ui.academicYears.boshlanish_sanasi")}
                        rules={[{ required: true, message: t("ui.academicYears.sana_kiritish_majburiy") }]}
                    >
                        <DatePicker style={{ width: '100%' }} placeholder={t("ui.academicYears.boshlanish_sanasini_tanlang")} />
                    </Form.Item>
                    <Form.Item
                        name="end_date"
                        label={t("ui.academicYears.tugash_sanasi")}
                        rules={[{ required: true, message: t("ui.academicYears.sana_kiritish_majburiy") }]}
                    >
                        <DatePicker style={{ width: '100%' }} placeholder={t("ui.academicYears.tugash_sanasini_tanlang")} />
                    </Form.Item>
                    <Form.Item
                        name="is_active"
                        label={t("ui.academicYears.joriy_faol_oquv_yili")}
                        valuePropName="checked"
                        extra={t("ui.academicYears.faol_qilsangiz_avvalgi_faol_oquv")}
                    >
                        <Switch checkedChildren={t("ui.common.faol")} unCheckedChildren={t("ui.academicYears.tugagan")} />
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
};

export default AcademicYears;
