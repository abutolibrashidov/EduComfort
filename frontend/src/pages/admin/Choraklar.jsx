import React, { useCallback, useEffect, useState } from "react";
import {
    Alert, Button, Card, DatePicker, Form, Input, message, Modal, Popconfirm,
    Space, Table, Tag, Typography,
} from "antd";
import { PlusOutlined, EditOutlined, DeleteOutlined, PlayCircleOutlined, LockOutlined, UnlockOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import axiosClient from "../../api/axiosClient";
import { AdminPage, B, Pill } from "../../components/AdminPage";

const { Text } = Typography;
const errText = (e, fallback) => {
    const d = e.response?.data?.detail;
    return Array.isArray(d) ? d.map((x) => x.msg).join("; ") : (typeof d === "string" ? d : fallback);
};

export default function Choraklar() {
    const [terms, setTerms] = useState([]);
    const [years, setYears] = useState([]);
    const [yearId, setYearId] = useState(null);
    const [loading, setLoading] = useState(false);
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form] = Form.useForm();

    const fetchYears = useCallback(async () => {
        try {
            const { data } = await axiosClient.get("/academic-years/");
            setYears(data);
            setYearId((prev) => (data.some((y) => y.id === prev) ? prev : data.find((y) => y.is_active)?.id ?? data[0]?.id ?? null));
        } catch (e) {
            message.error(errText(e, "O'quv yillari yuklanmadi"));
        }
    }, []);

    const fetchTerms = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get("/terms/", { params: yearId ? { academic_year_id: yearId } : {} });
            setTerms(data);
        } catch (e) {
            message.error(errText(e, "Choraklar yuklanmadi"));
        } finally {
            setLoading(false);
        }
    }, [yearId]);

    useEffect(() => { fetchYears(); }, [fetchYears]);
    useEffect(() => { if (yearId) fetchTerms(); }, [yearId, fetchTerms]);

    const openEdit = (term) => {
        setEditing(term);
        form.setFieldsValue({
            name: term.name,
            start_date: dayjs(term.start_date),
            end_date: dayjs(term.end_date),
        });
        setModalOpen(true);
    };

    const openCreate = () => {
        setEditing(null);
        form.resetFields();
        form.setFieldsValue({ name: `${terms.length + 1}-chorak` });
        setModalOpen(true);
    };

    const submit = async (values) => {
        const payload = {
            name: values.name?.trim(),
            start_date: values.start_date.format("YYYY-MM-DD"),
            end_date: values.end_date.format("YYYY-MM-DD"),
            academic_year_id: yearId,
        };
        try {
            if (editing) await axiosClient.put(`/terms/${editing.id}`, payload);
            else await axiosClient.post("/terms/", payload);
            message.success(editing ? "Chorak yangilandi" : "Chorak qo'shildi");
            setModalOpen(false);
            fetchTerms();
        } catch (e) {
            message.error(errText(e, "Saqlashda xatolik"));
        }
    };

    const action = async (term, kind) => {
        try {
            const { data } = await axiosClient.post(`/terms/${term.id}/${kind}`);
            if (kind === "open") message.success(`${term.name} boshlandi: endi baholar shu chorakka qo'yiladi`);
            else if (kind === "close") message.success(`${term.name} yopildi${data.filled_grades ? `: ${data.filled_grades} ta chorak bahosi o'rtachadan chiqarildi` : ""}`);
            else message.success(`${term.name} qayta ochildi`);
            fetchTerms();
        } catch (e) {
            message.error(errText(e, "Amalni bajarib bo'lmadi"));
        }
    };

    const remove = async (id) => {
        try {
            await axiosClient.delete(`/terms/${id}`);
            message.success("Chorak o'chirildi");
            fetchTerms();
        } catch (e) {
            message.error(errText(e, "O'chirib bo'lmadi"));
        }
    };

    const columns = [
        { title: "Chorak", dataIndex: "name", key: "name", render: (v) => <Text strong>{v}</Text> },
        { title: "Boshlanadi", dataIndex: "start_date", key: "start_date" },
        { title: "Tugash sanasi", dataIndex: "end_date", key: "end_date" },
        {
            title: "Holat", key: "status",
            render: (_, r) => r.is_closed
                ? <Pill bg="#e2e8f0" color="#334155">Yopilgan{r.closed_at ? ` · ${dayjs(r.closed_at).format("DD.MM.YYYY")}` : ""}</Pill>
                : r.is_active
                    ? <Pill bg="#d1fae5" color="#065f46">Joriy chorak</Pill>
                    : <Tag>Boshlanmagan</Tag>,
        },
        {
            title: "Amallar", key: "actions", width: 300,
            render: (_, r) => (
                <Space size={4} wrap>
                    {!r.is_closed && !r.is_active && (
                        <Popconfirm title={`${r.name}ni boshlash?`} description="Joriy chorak shu bo'ladi, o'qituvchilar baholarni shu chorakka qo'yadi." okText="Boshlash" cancelText="Yo'q" onConfirm={() => action(r, "open")}>
                            <Button size="small" type="primary" icon={<PlayCircleOutlined />}>Boshlash</Button>
                        </Popconfirm>
                    )}
                    {!r.is_closed && (
                        <Popconfirm
                            title={`${r.name}ni yopish?`}
                            description={<div style={{ maxWidth: 280 }}>Kundalik baholar qulflanadi. Chorak bahosi qo'yilmagan o'quvchilarga o'rtacha bahodan (yaxlitlab) chorak bahosi qo'yiladi.</div>}
                            okText="Yopish" cancelText="Yo'q" onConfirm={() => action(r, "close")}
                        >
                            <Button size="small" danger icon={<LockOutlined />}>Yopish</Button>
                        </Popconfirm>
                    )}
                    {r.is_closed && (
                        <Popconfirm title={`${r.name}ni qayta ochish?`} description="O'qituvchilar yana baho qo'ya oladi." okText="Ochish" cancelText="Yo'q" onConfirm={() => action(r, "reopen")}>
                            <Button size="small" icon={<UnlockOutlined />}>Qayta ochish</Button>
                        </Popconfirm>
                    )}
                    <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)} />
                    <Popconfirm title="Chorakni o'chirish?" okText="Ha" cancelText="Yo'q" onConfirm={() => remove(r.id)}>
                        <Button size="small" danger icon={<DeleteOutlined />} />
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <AdminPage
            title="Choraklar"
            subtitle="O'quv yilining 4 ta choragi: sanalarini belgilang, chorakni boshlang va tugaganda yoping"
            extra={
                <Button type="primary" icon={<PlusOutlined />} size="large" onClick={openCreate} disabled={terms.length >= 4}
                    style={{ background: B.primary, borderColor: B.primary, borderRadius: 8, fontWeight: 600 }}>
                    Chorak qo'shish
                </Button>
            }
        >
            <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
                <Alert
                    type="info" showIcon style={{ marginBottom: 16 }}
                    message="Yangi o'quv yili ochilganda 4 ta chorak avtomatik yaratiladi. Sanalarni tahrirlang, chorakni «Boshlash» bilan joriy qiling va tugaganda «Yopish»ni bosing: yopilgan chorakka baho qo'yib bo'lmaydi, chorak baholari chiqariladi."
                />
                <div style={{ marginBottom: 12 }}>
                    <Text type="secondary" style={{ marginRight: 8 }}>O'quv yili:</Text>
                    {years.map((y) => (
                        <Button key={y.id} size="small" type={y.id === yearId ? "primary" : "default"} onClick={() => setYearId(y.id)} style={{ marginRight: 6 }}>
                            {y.name}
                        </Button>
                    ))}
                </div>
                <Table rowKey="id" columns={columns} dataSource={terms} loading={loading} pagination={false} locale={{ emptyText: "Bu yil uchun choraklar yo'q" }} />
            </Card>

            <Modal
                title={editing ? "Chorakni tahrirlash" : "Yangi chorak"}
                open={modalOpen}
                onCancel={() => setModalOpen(false)}
                onOk={() => form.submit()}
                okText="Saqlash"
                cancelText="Bekor qilish"
                width={480}
            >
                <Form form={form} layout="vertical" onFinish={submit} style={{ paddingTop: 12 }}>
                    <Form.Item name="name" label="Nomi" rules={[{ required: true, message: "Nomni kiriting" }]}>
                        <Input placeholder="1-chorak" />
                    </Form.Item>
                    <Form.Item name="start_date" label="Boshlanish sanasi" rules={[{ required: true, message: "Sana tanlang" }]}>
                        <DatePicker style={{ width: "100%" }} format="YYYY-MM-DD" />
                    </Form.Item>
                    <Form.Item name="end_date" label="Tugash sanasi" rules={[{ required: true, message: "Sana tanlang" }]}>
                        <DatePicker style={{ width: "100%" }} format="YYYY-MM-DD" />
                    </Form.Item>
                </Form>
            </Modal>
        </AdminPage>
    );
}
