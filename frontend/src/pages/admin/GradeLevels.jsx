import React, { useEffect, useState } from 'react';
import { Table, Button, Modal, Form, Input, InputNumber, message, Popconfirm, Space, Typography, Card, Tag } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, TeamOutlined } from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { useTranslation } from 'react-i18next';

const { Title, Text } = Typography;

const GradeLevels = () => {
    const { t } = useTranslation();
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(false);
    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form] = Form.useForm();

    const fetchGrades = async () => {
        setLoading(true);
        try {
            const { data: res } = await axiosClient.get('/grade-levels/');
            setData(res);
        } catch {
            message.error(t("ui.gradeLevels.sinflarni_yuklashda_xato"));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchGrades(); }, []);

    const handleSubmit = async (values) => {
        try {
            if (editingId) {
                await axiosClient.put(`/grade-levels/${editingId}`, values);
                message.success(t("ui.gradeLevels.sinf_yangilandi"));
            } else {
                await axiosClient.post('/grade-levels/', values);
                message.success(t("ui.common.sinf_muvaffaqiyatli_yaratildi"));
            }
            setModalOpen(false);
            form.resetFields();
            setEditingId(null);
            fetchGrades();
        } catch {
            message.error(t("ui.common.saqlashda_xato_yuz_berdi"));
        }
    };

    const handleEdit = (record) => {
        setEditingId(record.id);
        form.setFieldsValue(record);
        setModalOpen(true);
    };

    const handleDelete = async (id) => {
        try {
            await axiosClient.delete(`/grade-levels/${id}`);
            message.success(t("ui.common.sinf_ochirildi"));
            fetchGrades();
        } catch {
            message.error(t("ui.common.ochirishda_xato"));
        }
    };

    const columns = [
        {
            title: t("ui.common.sinf_nomi"),
            dataIndex: 'name',
            key: 'name',
            render: (name, rec) => (
                <div>
                    <Tag color="blue" style={{ marginRight: 8 }}>{rec.sequence}{t("ui.gradeLevels.sinf")}</Tag>
                    <Text strong>{name}</Text>
                </div>
            ),
        },
        {
            title: t("ui.gradeLevels.tartib"),
            dataIndex: 'sequence',
            key: 'sequence',
            sorter: (a, b) => a.sequence - b.sequence,
            width: 100,
        },
        {
            title: t("ui.common.oylik_tolov"),
            dataIndex: 'monthly_fee',
            key: 'monthly_fee',
            render: v => v
                ? <Text strong style={{ color: '#52c41a' }}>{Number(v).toLocaleString()} {t("ui.common.som")}</Text>
                : <Text type="secondary">{t("ui.common.belgilanmagan")}</Text>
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
                        title={t("ui.gradeLevels.sinfni_ochirishni_tasdiqlaysizmi")}
                        okText={t("ui.common.ha_ochirish")}
                        cancelText={t("ui.common.bekor")}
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
                            <TeamOutlined style={{ marginRight: 8, color: '#4F46E5' }} />
                           {t("ui.gradeLevels.sinflar_1_11_sinf")}
                        </Title>
                        <Text type="secondary">{t("ui.gradeLevels.maktabingizning_barcha_sinflarini_boshqaring")}</Text>
                    </div>
                    <Button
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={() => { setEditingId(null); form.resetFields(); setModalOpen(true); }}
                    >
                       {t("ui.gradeLevels.yangi_sinf")}
                    </Button>
                </div>
                <Table
                    rowKey="id"
                    columns={columns}
                    dataSource={data}
                    loading={loading}
                    locale={{ emptyText: t("ui.gradeLevels.hali_sinflar_qoshilmagan") }}
                />
            </Card>

            <Modal
                title={editingId ? t("ui.common.sinfni_tahrirlash") : t("ui.gradeLevels.yangi_sinf_qoshish")}
                open={modalOpen}
                onCancel={() => setModalOpen(false)}
                onOk={() => form.submit()}
                okText={t("ui.common.saqlash")}
                cancelText={t("ui.common.bekor_qilish")}
            >
                <Form form={form} layout="vertical" onFinish={handleSubmit}>
                    <Form.Item
                        name="name"
                        label={t("ui.common.sinf_nomi")}
                        rules={[{ required: true, message: t("ui.common.sinf_nomini_kiriting") }]}
                    >
                        <Input placeholder={t("ui.gradeLevels.masalan_1_a_sinf")} />
                    </Form.Item>
                    <Form.Item
                        name="sequence"
                        label={t("ui.gradeLevels.sinf_raqami_tartib")}
                        rules={[{ required: true, message: t("ui.gradeLevels.tartib_raqamini_kiriting") }]}
                        extra={t("ui.gradeLevels.1_dan_11_gacha_bolgan")}
                    >
                        <InputNumber min={1} max={11} style={{ width: '100%' }} placeholder={t("ui.gradeLevels.masalan_1")} />
                    </Form.Item>
                    <Form.Item
                        name="monthly_fee"
                        label={t("ui.gradeLevels.oylik_tolov_miqdori_ixtiyoriy")}
                        extra={t("ui.gradeLevels.bosh_qoldirsangiz_muassasa_umumiy_narxi")}
                    >
                        <Space.Compact style={{ width: '100%' }}>
                            <InputNumber
                                min={0}
                                style={{ flex: 1 }}
                                placeholder={t("ui.gradeLevels.masalan_500000")}
                                formatter={v => v ? `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''}
                            />
                            <div style={{ background: '#fafafa', border: '1px solid #d9d9d9', borderLeft: 0, padding: '0 11px', lineHeight: '30px', color: 'rgba(0, 0, 0, 0.45)' }}>{t("ui.common.som")}</div>
                        </Space.Compact>
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
};

export default GradeLevels;
