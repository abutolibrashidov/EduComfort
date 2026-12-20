import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    Alert, Button, Card, Col, DatePicker, Input, InputNumber, message, Row, Select, Space,
    Statistic, Table, Tabs, Tag, Tooltip, Typography,
} from "antd";
import { LockOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import axiosClient from "../api/axiosClient";
import { AdminPage, B, Pill } from "../components/AdminPage";
import { useSearchParams } from "react-router-dom";

const { Text, Title } = Typography;

const STATUS_META = {
    present: { color: "#047857", label: "Keldi" },
    absent: { color: "#dc2626", label: "Kelmadi" },
    late: { color: "#b45309", label: "Kechikdi" },
    excused: { color: "#2563eb", label: "Sababli" },
};
const errText = (e, fallback) => {
    const d = e.response?.data?.detail;
    return Array.isArray(d) ? d.map((x) => x.msg).join("; ") : (typeof d === "string" ? d : fallback);
};
const markColor = (v, max) => (v == null ? "default" : v / max >= 0.8 ? "green" : v / max >= 0.6 ? "gold" : "volcano");

/** A quarter/annual grade cell: the set grade in bold, else the provisional value in grey. */
const ResultCell = ({ value, isFinal }) => {
    if (value == null) return <Text type="secondary">—</Text>;
    return isFinal
        ? <Text strong>{value}</Text>
        : <Tooltip title="Hali qo'yilmagan: o'rtacha baho"><Text type="secondary" italic>{value}</Text></Tooltip>;
};

/** Grade picker for a quarter or annual grade: 1..max for the 5-point scale, a number field for 100-point. */
function FinalGradeInput({ value, max, disabled, onSave, placeholder }) {
    const [v, setV] = useState(value);
    useEffect(() => setV(value), [value]);
    if (max <= 5) {
        return (
            <Select
                size="small" style={{ width: 70 }} allowClear disabled={disabled} value={value ?? undefined}
                placeholder={placeholder ?? "—"}
                options={Array.from({ length: max }, (_, i) => ({ value: max - i, label: max - i }))}
                onChange={(nv) => onSave(nv ?? null)}
            />
        );
    }
    return (
        <InputNumber
            size="small" style={{ width: 80 }} min={1} max={max} precision={0} disabled={disabled}
            value={v} placeholder={placeholder != null ? String(placeholder) : "—"}
            onChange={setV}
            onBlur={() => v !== value && onSave(v ?? null)}
            onPressEnter={() => v !== value && onSave(v ?? null)}
        />
    );
}

export default function SchoolJournal({ scope = "admin", initialTab }) {
    const isTeacher = scope === "teacher";
    const [searchParams] = useSearchParams();
    const [classes, setClasses] = useState([]);
    const [classId, setClassId] = useState(() => {
        const q = Number(searchParams.get("class_id"));
        return Number.isFinite(q) && q > 0 ? q : null;
    });
    const [loadingClasses, setLoadingClasses] = useState(true);
    const [loading, setLoading] = useState(false);
    const [date, setDate] = useState(dayjs());
    const [attendance, setAttendance] = useState(null);
    const [marks, setMarks] = useState({});
    const [notes, setNotes] = useState({});
    const [subjectId, setSubjectId] = useState(null);
    const [termId, setTermId] = useState(null);
    const [gradeData, setGradeData] = useState(null);
    const [draft, setDraft] = useState({});
    const [finalData, setFinalData] = useState(null);
    const [summary, setSummary] = useState(null);
    const [tab, setTab] = useState(initialTab || null);
    const [saving, setSaving] = useState(false);

    const selectedClass = useMemo(() => classes.find((c) => c.id === classId) || null, [classes, classId]);
    // Admins see everything; a teacher is the class's homeroom teacher (sinf rahbari) or teaches a subject there
    const isHomeroom = !isTeacher || selectedClass?.role === "homeroom";
    const tabKeys = isHomeroom ? ["attendance", "marks", "final", "report"] : ["marks", "final"];
    const activeTab = tabKeys.includes(tab) ? tab : tabKeys[0];

    const subjects = gradeData?.subjects || [];
    const subject = subjects.find((s) => s.id === subjectId) || null;
    const terms = gradeData?.terms || [];
    const term = terms.find((t) => t.id === termId) || null;
    const maxGrade = gradeData?.max_grade || finalData?.max_grade || 5;
    const canMark = Boolean(subject?.can_grade) && term && !term.is_closed;

    useEffect(() => {
        (async () => {
            setLoadingClasses(true);
            try {
                const { data } = isTeacher
                    ? await axiosClient.get("/teacher/school-classes")
                    : await axiosClient.get("/school_classes/", { params: { limit: 500 } });
                setClasses(data);
                setClassId((prev) => (data.some((c) => c.id === prev) ? prev : data[0]?.id ?? null));
            } catch (e) {
                message.error(errText(e, "Sinflar yuklanmadi"));
            } finally {
                setLoadingClasses(false);
            }
        })();
    }, [isTeacher]);

    useEffect(() => {
        setGradeData(null);
        setFinalData(null);
        setSummary(null);
        setSubjectId(null);
        setTermId(null);
    }, [classId]);

    const loadAttendance = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get(`/school_classes/${classId}/attendance`, { params: { date: date.format("YYYY-MM-DD") } });
            setAttendance(data);
            setMarks(Object.fromEntries(data.students.map((s) => [s.student_id, s.status])));
            setNotes(Object.fromEntries(data.students.map((s) => [s.student_id, s.note || ""])));
        } catch (e) {
            message.error(errText(e, "Yo'qlama yuklanmadi"));
        } finally {
            setLoading(false);
        }
    }, [classId, date]);

    const loadGrades = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get(`/school_classes/${classId}/grades`, { params: termId ? { term_id: termId } : {} });
            setGradeData(data);
            setTermId((prev) => (data.terms?.some((t) => t.id === prev) ? prev : data.term_id));
            setSubjectId((prev) => (data.subjects?.some((s) => s.id === prev) ? prev : (data.subjects?.find((s) => s.can_grade) || data.subjects?.[0])?.id ?? null));
        } catch (e) {
            message.error(errText(e, "Baholar yuklanmadi"));
        } finally {
            setLoading(false);
        }
    }, [classId, termId]);

    const loadFinal = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get(`/school_classes/${classId}/final-grades`, { params: subjectId ? { subject_id: subjectId } : {} });
            setFinalData(data);
            if (data.subject_id !== subjectId) setSubjectId(data.subject_id);
        } catch (e) {
            message.error(errText(e, "Chorak baholari yuklanmadi"));
        } finally {
            setLoading(false);
        }
    }, [classId, subjectId]);

    const loadSummary = useCallback(async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get(`/school_classes/${classId}/summary`);
            setSummary(data);
        } catch (e) {
            message.error(errText(e, "Sinf ma'lumotlari yuklanmadi"));
        } finally {
            setLoading(false);
        }
    }, [classId]);

    useEffect(() => {
        if (!classId || !selectedClass) return;
        if (activeTab === "attendance") loadAttendance();
        else if (activeTab === "marks") loadGrades();
        else if (activeTab === "final") loadFinal();
        else loadSummary();
    }, [classId, selectedClass, activeTab, loadAttendance, loadGrades, loadFinal, loadSummary]);

    // The day's marks of the chosen subject, ready to edit
    useEffect(() => {
        if (!gradeData || !subjectId) return setDraft({});
        setDraft(Object.fromEntries(
            gradeData.records
                .filter((r) => r.subject_id === subjectId && r.date === date.format("YYYY-MM-DD"))
                .map((r) => [r.student_id, r.value])
        ));
    }, [gradeData, subjectId, date]);

    // Picking a quarter moves the date into it when the date lies outside
    useEffect(() => {
        if (!term) return;
        const d = date.format("YYYY-MM-DD");
        if (d < term.start_date || d > term.end_date) {
            const today = dayjs().format("YYYY-MM-DD");
            setDate(dayjs(today >= term.start_date && today <= term.end_date ? today : term.end_date < today ? term.end_date : term.start_date));
        }
    }, [term]); // eslint-disable-line react-hooks/exhaustive-deps

    const saveAttendance = async () => {
        setSaving(true);
        try {
            const records = (attendance?.students || []).map((s) => ({ student_id: s.student_id, status: marks[s.student_id] || "present", note: notes[s.student_id] || null }));
            await axiosClient.post(`/school_classes/${classId}/attendance`, { date: date.format("YYYY-MM-DD"), records });
            message.success("Yo'qlama saqlandi");
            loadAttendance();
        } catch (e) {
            message.error(errText(e, "Yo'qlama saqlanmadi"));
        } finally {
            setSaving(false);
        }
    };

    const saveGrade = async (studentId) => {
        const value = draft[studentId];
        if (value == null) return message.warning("Avval baho kiriting");
        setSaving(true);
        try {
            await axiosClient.post(`/school_classes/${classId}/grades`, {
                student_id: studentId, subject_id: subjectId, term_id: termId, value: Number(value), date: date.format("YYYY-MM-DD"),
            });
            message.success("Baho saqlandi");
            loadGrades();
        } catch (e) {
            message.error(errText(e, "Baho saqlanmadi"));
        } finally {
            setSaving(false);
        }
    };

    const deleteGrade = async (gradeId) => {
        try {
            await axiosClient.delete(`/school_classes/${classId}/grades/${gradeId}`);
            message.success("Baho o'chirildi");
            loadGrades();
        } catch (e) {
            message.error(errText(e, "Baho o'chirilmadi"));
        }
    };

    const saveFinal = async (studentId, finalTermId, value) => {
        try {
            await axiosClient.put(`/school_classes/${classId}/final-grades`, {
                student_id: studentId, subject_id: finalData.subject_id, term_id: finalTermId, value,
            });
            message.success(value == null ? "Baho olib tashlandi" : finalTermId ? "Chorak bahosi saqlandi" : "Yillik baho saqlandi");
            loadFinal();
        } catch (e) {
            message.error(errText(e, "Baho saqlanmadi"));
        }
    };

    const attendanceColumns = [
        { title: "O'quvchi", key: "student", render: (_, r) => <Text strong>{r.student_name}</Text> },
        {
            title: "Holat", key: "status", align: "center",
            render: (_, r) => (
                <Space size={4} wrap>
                    {Object.entries(STATUS_META).map(([key, meta]) => (
                        <span key={key} onClick={() => setMarks((p) => ({ ...p, [r.student_id]: key }))} style={{ cursor: "pointer" }}>
                            <Pill bg={marks[r.student_id] === key ? meta.color : "#f1f5f9"} color={marks[r.student_id] === key ? "#fff" : meta.color}>
                                {meta.label}
                            </Pill>
                        </span>
                    ))}
                </Space>
            ),
        },
        {
            title: "Izoh", key: "note",
            render: (_, r) => (
                <Input size="small" value={notes[r.student_id] || ""} placeholder="Sabab..."
                    onChange={(e) => setNotes((p) => ({ ...p, [r.student_id]: e.target.value }))} />
            ),
        },
    ];

    const gradeColumns = [
        { title: "O'quvchi", key: "student", render: (_, r) => <Text strong>{r.student_name}</Text> },
        ...(canMark ? [{
            title: `Baho (${date.format("DD.MM")})`, key: "grade", width: 200,
            render: (_, r) => (
                <Space>
                    <InputNumber min={1} max={maxGrade} precision={0} style={{ width: 80 }}
                        value={draft[r.student_id] ?? null}
                        onChange={(v) => setDraft((p) => ({ ...p, [r.student_id]: v }))}
                        onPressEnter={() => saveGrade(r.student_id)} />
                    <Button size="small" type="primary" loading={saving} onClick={() => saveGrade(r.student_id)}>Saqlash</Button>
                </Space>
            ),
        }] : []),
        {
            title: "Chorakdagi baholar", key: "history",
            render: (_, r) => {
                const list = gradeData?.records?.filter((g) => g.student_id === r.student_id && g.subject_id === subjectId) || [];
                if (!list.length) return <Text type="secondary">—</Text>;
                return (
                    <Space size={4} wrap>
                        {list.map((g) => (
                            <Tooltip key={g.id} title={dayjs(g.date).format("DD.MM.YYYY")}>
                                <Tag color={markColor(g.value, maxGrade)} closable={canMark}
                                    onClose={(e) => { e.preventDefault(); deleteGrade(g.id); }}>
                                    {g.value}
                                </Tag>
                            </Tooltip>
                        ))}
                    </Space>
                );
            },
        },
        {
            title: "O'rtacha", key: "avg", width: 90, align: "center",
            render: (_, r) => {
                const vals = gradeData?.records?.filter((g) => g.student_id === r.student_id && g.subject_id === subjectId).map((g) => g.value) || [];
                return vals.length ? <Text strong>{(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)}</Text> : "—";
            },
        },
    ];

    const finalTerms = finalData?.terms || [];
    const finalColumns = [
        { title: "O'quvchi", dataIndex: "student_name", key: "student_name", fixed: "left", render: (v) => <Text strong>{v}</Text> },
        ...finalTerms.map((t) => ({
            title: <span>{t.name}{t.is_closed && <LockOutlined style={{ marginLeft: 4, color: "#94a3b8" }} />}</span>,
            key: `t-${t.id}`, align: "center", width: 130,
            render: (_, r) => {
                const q = r.quarters.find((x) => x.term_id === t.id);
                const editable = finalData.can_grade && (!t.is_closed || !isTeacher);
                return (
                    <Space direction="vertical" size={2}>
                        {editable
                            ? <FinalGradeInput value={q?.final ?? null} max={maxGrade}
                                placeholder={q?.average != null ? Math.round(q.average) : undefined}
                                onSave={(v) => saveFinal(r.student_id, t.id, v)} />
                            : <ResultCell value={q?.value ?? null} isFinal={q?.is_final} />}
                        <Text type="secondary" style={{ fontSize: 11 }}>
                            {q?.marks ? `o'rt. ${q.average} · ${q.marks} ta` : "baho yo'q"}
                        </Text>
                    </Space>
                );
            },
        })),
        {
            title: "Yillik", key: "annual", align: "center", width: 130, fixed: "right",
            render: (_, r) => (
                <Space direction="vertical" size={2}>
                    {finalData.can_grade
                        ? <FinalGradeInput value={r.annual.final} max={maxGrade} placeholder={r.annual.suggested ?? undefined}
                            onSave={(v) => saveFinal(r.student_id, null, v)} />
                        : <ResultCell value={r.annual.value} isFinal={r.annual.is_final} />}
                    {r.annual.suggested != null && <Text type="secondary" style={{ fontSize: 11 }}>taklif: {r.annual.suggested}</Text>}
                </Space>
            ),
        },
    ];

    const reportSubjects = summary?.grades?.subjects || [];
    const reportTerms = summary?.grades?.terms || [];
    const reportColumns = [
        { title: "O'quvchi", dataIndex: "student_name", key: "student_name", fixed: "left", width: 180 },
        ...reportSubjects.map((s) => ({
            title: s.name, key: `s-${s.id}`,
            children: [
                ...reportTerms.map((t) => ({
                    title: `${t.sequence}-ch`, key: `${s.id}-${t.id}`, width: 56, align: "center",
                    render: (_, r) => {
                        const q = r.subjects.find((x) => x.subject_id === s.id)?.quarters.find((x) => x.term_id === t.id);
                        return <ResultCell value={q?.value ?? null} isFinal={q?.is_final} />;
                    },
                })),
                {
                    title: "Yil", key: `${s.id}-y`, width: 56, align: "center",
                    render: (_, r) => {
                        const a = r.subjects.find((x) => x.subject_id === s.id)?.annual;
                        return <ResultCell value={a?.value ?? null} isFinal={a?.is_final} />;
                    },
                },
            ],
        })),
        {
            title: "O'rtacha", key: "annual", fixed: "right", width: 90, align: "center",
            render: (_, r) => (r.annual != null ? <Text strong>{r.annual}</Text> : "—"),
        },
    ];

    const reportAttendanceColumns = [
        { title: "O'quvchi", dataIndex: "student_name", key: "student_name" },
        { title: "Jami", dataIndex: "total", key: "total" },
        { title: "Keldi", dataIndex: "present", key: "present" },
        { title: "Kelmadi", dataIndex: "absent", key: "absent" },
        { title: "Kechikdi", dataIndex: "late", key: "late" },
        { title: "Sababli", dataIndex: "excused", key: "excused" },
        { title: "Davomat %", dataIndex: "attendance_rate", key: "rate", render: (v) => `${v}%` },
    ];

    const subjectSelect = (list) => (
        <Select style={{ width: "100%" }} value={subjectId} onChange={setSubjectId} showSearch optionFilterProp="label"
            placeholder="Fan tanlang"
            options={list.map((s) => ({ value: s.id, label: s.can_grade ? s.name : `${s.name} · faqat ko'rish` }))} />
    );

    const tabItems = [
        isHomeroom && {
            key: "attendance", label: "Yo'qlama",
            children: (
                <>
                    <Space style={{ marginBottom: 12 }} wrap>
                        <DatePicker value={date} onChange={(v) => v && setDate(v)} allowClear={false} format="DD.MM.YYYY" />
                        <Button type="primary" loading={saving} onClick={saveAttendance}>Saqlash</Button>
                        {attendance && !attendance.saved && <Tag color="orange">Bu kun uchun yo'qlama hali qilinmagan</Tag>}
                    </Space>
                    <Table rowKey="student_id" columns={attendanceColumns} dataSource={attendance?.students || []} loading={loading} pagination={false} size="small" scroll={{ x: "max-content" }} />
                </>
            ),
        },
        {
            key: "marks", label: "Kundalik baholar",
            children: (
                <>
                    <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
                        <Col xs={24} sm={9}>
                            <Text type="secondary" style={{ display: "block", marginBottom: 4 }}>Fan</Text>
                            {subjectSelect(subjects)}
                        </Col>
                        <Col xs={12} sm={8}>
                            <Text type="secondary" style={{ display: "block", marginBottom: 4 }}>Chorak</Text>
                            <Select style={{ width: "100%" }} value={termId} onChange={setTermId} placeholder="Chorak tanlang"
                                options={terms.map((t) => ({ value: t.id, label: `${t.name}${t.is_closed ? " · yopilgan" : t.is_active ? " · joriy" : ""}` }))} />
                        </Col>
                        <Col xs={12} sm={7}>
                            <Text type="secondary" style={{ display: "block", marginBottom: 4 }}>Sana</Text>
                            <DatePicker style={{ width: "100%" }} value={date} onChange={(v) => v && setDate(v)} allowClear={false} format="DD.MM.YYYY"
                                disabledDate={(d) => term && (d.format("YYYY-MM-DD") < term.start_date || d.format("YYYY-MM-DD") > term.end_date)} />
                        </Col>
                    </Row>
                    {gradeData && !subjects.length && (
                        <Alert type="warning" showIcon style={{ marginBottom: 12 }}
                            message="Bu sinfda sizga biriktirilgan fan yo'q. Maktab rahbariyati dars jadvalida sizni fan o'qituvchisi qilib belgilashi kerak." />
                    )}
                    {term?.is_closed && <Alert type="info" showIcon icon={<LockOutlined />} style={{ marginBottom: 12 }} message={`${term.name} yopilgan: baholarni faqat ko'rish mumkin`} />}
                    {subject && !subject.can_grade && <Alert type="info" showIcon style={{ marginBottom: 12 }} message="Bu fanni boshqa o'qituvchi o'tadi: siz faqat ko'ra olasiz" />}
                    {subjectId && termId && (
                        <Table rowKey="student_id" columns={gradeColumns} dataSource={gradeData?.students || []} loading={loading} pagination={false} size="small" scroll={{ x: "max-content" }} />
                    )}
                </>
            ),
        },
        {
            key: "final", label: "Chorak va yillik baholar",
            children: (
                <>
                    <Row gutter={[12, 12]} style={{ marginBottom: 12 }}>
                        <Col xs={24} sm={9}>
                            <Text type="secondary" style={{ display: "block", marginBottom: 4 }}>Fan</Text>
                            {subjectSelect(finalData?.subjects || subjects)}
                        </Col>
                    </Row>
                    <Alert type="info" showIcon style={{ marginBottom: 12 }}
                        message={finalData?.can_grade
                            ? "Chorak bahosini o'zingiz qo'ying yoki bo'sh qoldiring: direktor chorakni yopganda o'rtacha baho yaxlitlanib qo'yiladi. Yillik baho chorak baholaridan taklif qilinadi."
                            : "Kulrang qiymatlar — hali qo'yilmagan, o'rtacha baho."} />
                    <Table rowKey="student_id" columns={finalColumns} dataSource={finalData?.students || []} loading={loading} pagination={false} size="small" scroll={{ x: "max-content" }} />
                </>
            ),
        },
        isHomeroom && {
            key: "report", label: "Sinf hisoboti",
            children: (
                <>
                    <Title level={5}>Fanlar bo'yicha chorak va yillik baholar</Title>
                    <Table rowKey="student_id" columns={reportColumns} dataSource={summary?.grades?.students || []} loading={loading}
                        pagination={false} size="small" bordered scroll={{ x: "max-content" }} />
                    <Title level={5} style={{ marginTop: 24 }}>Davomat</Title>
                    <Table rowKey="student_id" columns={reportAttendanceColumns} dataSource={summary?.attendance || []} loading={loading} pagination={false} size="small" scroll={{ x: "max-content" }} />
                </>
            ),
        },
    ].filter(Boolean);

    return (
        <AdminPage
            title={isTeacher ? "Sinf kundaligi" : "Maktab kundaligi"}
            subtitle={isTeacher
                ? (isHomeroom ? "Sinf rahbari: yo'qlama, barcha fanlar baholari va sinf hisoboti" : "Fan o'qituvchisi: o'z faningizdan baho qo'yasiz")
                : "Sinflar bo'yicha yo'qlama, kundalik, chorak va yillik baholar"}
        >
            <Card style={{ borderRadius: 12, border: `1px solid ${B.border}`, marginBottom: 14 }}>
                <Row gutter={[12, 12]} align="middle">
                    <Col xs={24} sm={12}>
                        <Text type="secondary" style={{ display: "block", marginBottom: 4 }}>Sinf</Text>
                        <Select
                            style={{ width: "100%" }} size="large" loading={loadingClasses}
                            value={classId} onChange={setClassId} showSearch optionFilterProp="label"
                            placeholder="Sinf tanlang"
                            options={classes.map((c) => ({
                                value: c.id,
                                label: isTeacher
                                    ? `${c.name} · ${c.role === "homeroom" ? "Sinf rahbari" : (c.subjects || []).map((s) => s.name).join(", ") || "fan o'qituvchisi"}`
                                    : c.name,
                            }))}
                        />
                    </Col>
                    {selectedClass && (
                        <Col xs={12} sm={6}>
                            <Statistic title="O'quvchilar" value={selectedClass.student_count ?? selectedClass.current_students ?? "—"} suffix="ta" />
                        </Col>
                    )}
                    {selectedClass && isTeacher && (
                        <Col xs={12} sm={6}>
                            <Text type="secondary" style={{ display: "block", marginBottom: 4 }}>Rolingiz</Text>
                            {selectedClass.role === "homeroom"
                                ? <Pill bg="#ede9fe" color="#6d28d9">Sinf rahbari</Pill>
                                : <Pill bg="#e0f2fe" color="#0369a1">Fan o'qituvchisi</Pill>}
                        </Col>
                    )}
                </Row>
            </Card>

            {!classId ? (
                <Alert type="info" showIcon message={loadingClasses ? "Sinflar yuklanmoqda..." : (isTeacher
                    ? "Sizga sinf biriktirilmagan: sinf rahbari etib tayinlanishingiz yoki dars jadvalida fan o'qituvchisi bo'lishingiz kerak"
                    : "Hali sinf yo'q")} />
            ) : (
                <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
                    <Tabs activeKey={activeTab} onChange={setTab} items={tabItems} />
                </Card>
            )}
        </AdminPage>
    );
}
