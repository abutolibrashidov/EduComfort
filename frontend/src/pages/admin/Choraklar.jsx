import React, { useCallback, useEffect, useState } from "react";
import {
    Alert, Button, Card, DatePicker, Form, Input, message, Modal, Popconfirm,
    Space, Table, Tag, Typography,
} from "antd";
import { PlusOutlined, EditOutlined, DeleteOutlined, LockOutlined, UnlockOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import axiosClient from "../../api/axiosClient";
import { AdminPage, B, Pill } from "../../components/AdminPage";

const { Text } = Typography;
const errText = (e, fallback) => {
    const d = e.response?.data?.detail;
    return Array.isArray(d) ? d.map((x) => x.msg).join("; ") : (typeof d === "string" ? d : fallback);
};
const fmt = (d) => dayjs(d).format("DD.MM.YYYY");

/**
 * A quarter's state comes from its dates: it runs while today is inside them, and once it has ended
 * the director closes it (that fixes its quarter grades). Nothing has to be "started" by hand.
 */
function termState(t, today) {
    if (t.is_closed) return "closed";
    if (today < t.start_date) return "upcoming";
    if (today > t.end_date) return "ended";
    return "running";
}
const STATE_META = {
    running: { bg: "#d1fae5", color: "#065f46", label: "Davom etmoqda" },
    upcoming: { bg: "#f1f5f9", color: "#475569", label: "Hali boshlanmagan" },
    ended: { bg: "#fef3c7", color: "#92400e", label: "Tugadi — yopish kerak" },
    closed: { bg: "#e2e8f0", color: "#334155", label: "Yopilgan" },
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
            if (kind === "close") message.success(`${term.name} yopildi${data.filled_grades ? `: ${data.filled_grades} ta chorak bahosi qulflandi` : ""}`);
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

    const today = dayjs().format("YYYY-MM-DD");
    const current = terms.find((t) => termState(t, today) === "running") || null;
    const next = terms.find((t) => termState(t, today) === "upcoming") || null;
    const toClose = terms.filter((t) => termState(t, today) === "ended");

    const columns = [
        { title: "Chorak", dataIndex: "name", key: "name", render: (v) => <Text strong>{v}</Text> },
        {
            title: "Muddati", key: "dates",
            render: (_, r) => (
                <span>
                    {fmt(r.start_date)} — {fmt(r.end_date)}
                    <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                        {dayjs(r.end_date).diff(dayjs(r.start_date), "day") + 1} kun
                    </Text>
                </span>
            ),
        },
        {
            title: "Holat", key: "status",
            render: (_, r) => {
                const state = termState(r, today);
                const meta = STATE_META[state];
                return (
                    <Pill bg={meta.bg} color={meta.color}>
                        {meta.label}{state === "closed" && r.closed_at ? ` · ${fmt(r.closed_at)}` : ""}
                    </Pill>
                );
            },
        },
        {
            title: "Amallar", key: "actions", width: 260,
            render: (_, r) => (
                <Space size={4} wrap>
                    {!r.is_closed && (
                        <Popconfirm
                            title={`${r.name}ni yopish?`}
                            description={<div style={{ maxWidth: 280 }}>Kundalik baholar qulflanadi, har bir o'quvchining chorak bahosi o'rtacha bahodan (yaxlitlab) qat'iy bo'lib qoladi. Kerak bo'lsa keyin qayta ochish mumkin.</div>}
                            okText="Yopish" cancelText="Yo'q" onConfirm={() => action(r, "close")}
                        >
                            <Button size="small" danger type={termState(r, today) === "ended" ? "primary" : "default"} icon={<LockOutlined />}>Yopish</Button>
                        </Popconfirm>
                    )}
                    {r.is_closed && (
                        <Popconfirm title={`${r.name}ni qayta ochish?`} description="O'qituvchilar yana baho qo'ya oladi, chorak baholari qayta hisoblanadi." okText="Ochish" cancelText="Yo'q" onConfirm={() => action(r, "reopen")}>
                            <Button size="small" icon={<UnlockOutlined />}>Qayta ochish</Button>
                        </Popconfirm>
                    )}
                    <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)} aria-label="Tahrirlash" />
                    <Popconfirm title="Chorakni o'chirish?" okText="Ha" cancelText="Yo'q" onConfirm={() => remove(r.id)}>
                        <Button size="small" danger icon={<DeleteOutlined />} aria-label="O'chirish" />
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    // One line that says where the school is in the year right now
    const nowLine = current
        ? { type: "success", text: `Hozir ${current.name} davom etmoqda (${fmt(current.start_date)} — ${fmt(current.end_date)}), tugashiga ${dayjs(current.end_date).diff(dayjs(today), "day")} kun qoldi. O'qituvchilar baholarni shu chorakka qo'yadi.` }
        : next
            ? { type: "info", text: `Hozir ta'til: ${next.name} ${fmt(next.start_date)} kuni boshlanadi.` }
            : terms.length
                ? { type: "info", text: "Bu o'quv yilining barcha choraklari tugagan." }
                : null;

    return (
        <AdminPage
            title="Choraklar"
            subtitle="O'quv yilining 4 ta choragi: sanalarini to'g'ri belgilang, chorak tugagach uni yoping"
            extra={
                <Button type="primary" icon={<PlusOutlined />} size="large" onClick={openCreate} disabled={terms.length >= 4}
                    style={{ background: B.primary, borderColor: B.primary, borderRadius: 8, fontWeight: 600 }}>
                    Chorak qo'shish
                </Button>
            }
        >
            <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
                {nowLine && <Alert type={nowLine.type} showIcon style={{ marginBottom: 12 }} message={nowLine.text} />}
                {toClose.length > 0 && (
                    <Alert type="warning" showIcon style={{ marginBottom: 12 }}
                        message={`${toClose.map((t) => t.name).join(", ")} tugagan, lekin hali yopilmagan. Baholar to'liq qo'yilganini tekshirib, «Yopish»ni bosing.`} />
                )}
                <Alert
                    type="info" style={{ marginBottom: 16 }}
                    message={(
                        <div>
                            <div><b>Qanday ishlaydi:</b></div>
                            <div>1. O'quv yili ochilganda 4 ta chorak teng bo'lib yaratiladi — sanalarini maktabingiz jadvaliga moslab tahrirlang (ta'til kunlari choraklar orasida qoladi).</div>
                            <div>2. Chorak o'z sanalari kelganda o'zi boshlanadi: o'qituvchi baho qo'ygan kun qaysi chorakka tushsa, baho o'sha chorakka yoziladi.</div>
                            <div>3. Chorak bahosi — kundalik baholarning o'rtachasi, yillik baho — chorak baholarining o'rtachasi. Ular avtomatik hisoblanadi.</div>
                            <div>4. Chorak tugagach «Yopish»ni bosing: baholar qulflanadi. Xato bo'lsa «Qayta ochish» mumkin.</div>
                        </div>
                    )}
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
                        <DatePicker style={{ width: "100%" }} format="DD.MM.YYYY" />
                    </Form.Item>
                    <Form.Item name="end_date" label="Tugash sanasi" dependencies={["start_date"]}
                        rules={[
                            { required: true, message: "Sana tanlang" },
                            ({ getFieldValue }) => ({
                                validator: (_, v) => (!v || !getFieldValue("start_date") || !v.isBefore(getFieldValue("start_date"), "day")
                                    ? Promise.resolve()
                                    : Promise.reject(new Error("Tugash sanasi boshlanish sanasidan keyin bo'lsin"))),
                            }),
                        ]}>
                        <DatePicker style={{ width: "100%" }} format="DD.MM.YYYY" />
                    </Form.Item>
                </Form>
            </Modal>
        </AdminPage>
    );
}
