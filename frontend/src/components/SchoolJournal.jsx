import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
    Alert, Button, Card, Col, DatePicker, Input, InputNumber, message, Row, Select, Space,
    Statistic, Table, Tabs, Tag, Tooltip, Typography,
} from "antd";
import { CheckOutlined, LeftOutlined, LockOutlined, RightOutlined, SaveOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import axiosClient from "../api/axiosClient";
import { AdminPage, B, Pill } from "../components/AdminPage";
import { useSearchParams } from "react-router-dom";

const { Text, Title } = Typography;

const STATUS_META = {
    present: { color: "#047857", tint: "#ecfdf5", label: "Keldi" },
    absent: { color: "#dc2626", tint: "#fef2f2", label: "Kelmadi" },
    late: { color: "#b45309", tint: "#fffbeb", label: "Kechikdi" },
    excused: { color: "#2563eb", tint: "#eff6ff", label: "Sababli" },
};

/** One tappable button per status; the chosen one is filled with its colour. */
const StatusPicker = ({ value, onChange }) => (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {Object.entries(STATUS_META).map(([key, meta]) => {
            const on = value === key;
            return (
                <button key={key} type="button" onClick={() => onChange(key)}
                    style={{
                        minWidth: 84, height: 34, padding: "0 12px", borderRadius: 8, cursor: "pointer",
                        fontWeight: 600, fontSize: 13, transition: "all .15s",
                        border: `1.5px solid ${on ? meta.color : "#e2e8f0"}`,
                        background: on ? meta.color : "#fff",
                        color: on ? "#fff" : meta.color,
                    }}>
                    {meta.label}
                </button>
            );
        })}
    </div>
);

/** Square mark buttons (5-point scale): a tap saves, tapping the chosen mark again removes it. */
const MarkPicker = ({ value, max, disabled, onPick }) => (
    <div style={{ display: "flex", gap: 6 }}>
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
            const on = value === n;
            const color = n / max >= 0.8 ? "#047857" : n / max >= 0.6 ? "#b45309" : "#dc2626";
            return (
                <button key={n} type="button" disabled={disabled} onClick={() => onPick(on ? null : n)}
                    title={on ? "Bosib bahoni olib tashlang" : `${n} qo'yish`}
                    style={{
                        width: 36, height: 36, borderRadius: 8, fontWeight: 700, fontSize: 15,
                        cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
                        border: `1.5px solid ${on ? color : "#e2e8f0"}`,
                        background: on ? color : "#fff", color: on ? "#fff" : color,
                    }}>
                    {n}
                </button>
            );
        })}
    </div>
);
const WEEKDAYS = ["Yakshanba", "Dushanba", "Seshanba", "Chorshanba", "Payshanba", "Juma", "Shanba"];
const errText = (e, fallback) => {
    const d = e.response?.data?.detail;
    return Array.isArray(d) ? d.map((x) => x.msg).join("; ") : (typeof d === "string" ? d : fallback);
};
const markColor = (v, max) => (v == null ? "default" : v / max >= 0.8 ? "green" : v / max >= 0.6 ? "gold" : "volcano");

/** A quarter/annual grade: the rounded average of the marks, coloured like a mark; locked once the quarter is closed. */
const ResultCell = ({ value, isFinal, max = 5 }) => {
    if (value == null) return <Text type="secondary">—</Text>;
    return (
        <Tooltip title={isFinal ? "Chorak yopilgan: baho qat'iy" : "Kundalik baholarning o'rtachasi (chorak yopilguncha o'zgarishi mumkin)"}>
            <Tag color={markColor(value, max)} style={{ fontWeight: 700, fontSize: 14, minWidth: 30, textAlign: "center", marginInlineEnd: 0 }}>
                {value}{isFinal && <LockOutlined style={{ marginLeft: 4, fontSize: 11 }} />}
            </Tag>
        </Tooltip>
    );
};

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
    // Admins see everything; a teacher is the class's homeroom teacher (sinf rahbari) or teaches a subject there.
    // Every teacher of the class takes the day's attendance; the class report is the homeroom teacher's.
    const isHomeroom = !isTeacher || selectedClass?.role === "homeroom";
    const tabKeys = isHomeroom ? ["attendance", "marks", "final", "report"] : ["attendance", "marks", "final"];
    const activeTab = tabKeys.includes(tab) ? tab : tabKeys[0];

    const subjects = gradeData?.subjects || [];
    const subject = subjects.find((s) => s.id === subjectId) || null;
    const terms = gradeData?.terms || [];
    const term = terms.find((t) => t.id === termId) || null;
    const maxGrade = gradeData?.max_grade || finalData?.max_grade || 5;
    const canMark = Boolean(subject?.can_grade) && term && !term.is_closed;
    const todayIso = dayjs().format("YYYY-MM-DD");

    // A mark's day has to fall inside the chosen quarter: picking a quarter moves the day into it
    // (today if the quarter is running, else its last day, or its first day if it has not started yet)
    useEffect(() => {
        if (activeTab !== "marks" || !term) return;
        setDate((d) => {
            const iso = d.format("YYYY-MM-DD");
            if (iso >= term.start_date && iso <= term.end_date) return d;
            if (todayIso >= term.start_date && todayIso <= term.end_date) return dayjs();
            return dayjs(todayIso > term.end_date ? term.end_date : term.start_date);
        });
    }, [term?.id, activeTab]); // eslint-disable-line react-hooks/exhaustive-deps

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

    // The chosen day's mark of a student in the chosen subject (one mark per day)
    const dayMark = (studentId) => gradeData?.records?.find((g) =>
        g.student_id === studentId && g.subject_id === subjectId && g.date === date.format("YYYY-MM-DD")) || null;

    /** Saves the day's mark right away; null removes it. */
    const saveGrade = async (studentId, value = draft[studentId]) => {
        if (value == null || value === "") {
            const existing = dayMark(studentId);
            return existing ? deleteGrade(existing.id) : undefined;
        }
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

    const numberColumn = { title: "№", key: "n", width: 48, align: "center", render: (_, __, i) => <Text type="secondary">{i + 1}</Text> };

    const attendanceColumns = [
        numberColumn,
        { title: "O'quvchi", key: "student", render: (_, r) => <Text strong>{r.student_name}</Text> },
        {
            title: "Holat", key: "status",
            render: (_, r) => <StatusPicker value={marks[r.student_id] || "present"} onChange={(v) => setMarks((p) => ({ ...p, [r.student_id]: v }))} />,
        },
        {
            title: "Izoh", key: "note", width: 220,
            // A reason only matters when the student was not simply present
            render: (_, r) => ((marks[r.student_id] || "present") === "present"
                ? <Text type="secondary">—</Text>
                : <Input value={notes[r.student_id] || ""} placeholder="Sabab (ixtiyoriy)"
                    onChange={(e) => setNotes((p) => ({ ...p, [r.student_id]: e.target.value }))} />),
        },
    ];

    const attendanceCounts = Object.fromEntries(Object.keys(STATUS_META).map((k) => [k, 0]));
    (attendance?.students || []).forEach((s) => { attendanceCounts[marks[s.student_id] || "present"] += 1; });
    const attendanceDirty = (attendance?.students || []).some((s) =>
        (marks[s.student_id] || "present") !== s.status || (notes[s.student_id] || "") !== (s.note || ""));

    const gradeColumns = [
        numberColumn,
        { title: "O'quvchi", key: "student", render: (_, r) => <Text strong>{r.student_name}</Text> },
        ...(canMark ? [{
            title: `${date.format("DD.MM")} bahosi`, key: "grade", width: maxGrade <= 5 ? 230 : 130,
            render: (_, r) => (maxGrade <= 5
                ? <MarkPicker value={dayMark(r.student_id)?.value ?? null} max={maxGrade} disabled={saving}
                    onPick={(v) => saveGrade(r.student_id, v)} />
                : <InputNumber min={1} max={maxGrade} precision={0} style={{ width: 90 }} placeholder="Baho"
                    value={draft[r.student_id] ?? null}
                    onChange={(v) => setDraft((p) => ({ ...p, [r.student_id]: v }))}
                    onBlur={() => draft[r.student_id] !== (dayMark(r.student_id)?.value ?? undefined) && saveGrade(r.student_id)}
                    onPressEnter={() => saveGrade(r.student_id)} />),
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
                if (!vals.length) return <Text type="secondary">—</Text>;
                const a = vals.reduce((x, y) => x + y, 0) / vals.length;
                return <Tag color={markColor(a, maxGrade)} style={{ fontWeight: 700, fontSize: 13 }}>{a.toFixed(1)}</Tag>;
            },
        },
    ];

    const finalTerms = finalData?.terms || [];
    const finalColumns = [
        numberColumn,
        { title: "O'quvchi", dataIndex: "student_name", key: "student_name", fixed: "left", render: (v) => <Text strong>{v}</Text> },
        ...finalTerms.map((t) => ({
            title: <span>{t.name}{t.is_closed && <LockOutlined style={{ marginLeft: 4, color: "#94a3b8" }} />}</span>,
            key: `t-${t.id}`, align: "center", width: 130,
            render: (_, r) => {
                const q = r.quarters.find((x) => x.term_id === t.id);
                return (
                    <Space direction="vertical" size={2} align="center">
                        <ResultCell value={q?.value ?? null} isFinal={q?.is_final} max={maxGrade} />
                        {q?.marks > 0 && (
                            <Text type="secondary" style={{ fontSize: 11 }}>o'rt. {q.average} · {q.marks} ta</Text>
                        )}
                    </Space>
                );
            },
        })),
        {
            title: "Yillik", key: "annual", align: "center", width: 130, fixed: "right",
            render: (_, r) => (
                <ResultCell value={r.annual.value} isFinal={r.annual.is_final} max={maxGrade} />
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
                        return <ResultCell value={q?.value ?? null} isFinal={q?.is_final} max={maxGrade} />;
                    },
                })),
                {
                    title: "Yil", key: `${s.id}-y`, width: 56, align: "center",
                    render: (_, r) => {
                        const a = r.subjects.find((x) => x.subject_id === s.id)?.annual;
                        return <ResultCell value={a?.value ?? null} isFinal={a?.is_final} max={maxGrade} />;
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
        {
            key: "attendance", label: "Yo'qlama",
            children: (
                <>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                        {/* the arrows stay on the date's line on a phone; the picker takes what is left */}
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flex: "1 1 280px", maxWidth: 420, minWidth: 0 }}>
                            <Button icon={<LeftOutlined />} onClick={() => setDate((d) => d.subtract(1, "day"))} aria-label="Oldingi kun" />
                            <DatePicker value={date} onChange={(v) => v && setDate(v)} allowClear={false} format={(d) => `${d.format("DD.MM.YYYY")}, ${WEEKDAYS[d.day()]}`} style={{ flex: 1, minWidth: 0 }} />
                            <Button icon={<RightOutlined />} onClick={() => setDate((d) => d.add(1, "day"))} aria-label="Keyingi kun" />
                            {!date.isSame(dayjs(), "day") && <Button onClick={() => setDate(dayjs())}>Bugun</Button>}
                        </div>
                        <Space wrap className="sj-actions">
                            <Button icon={<CheckOutlined />}
                                onClick={() => setMarks(Object.fromEntries((attendance?.students || []).map((s) => [s.student_id, "present"])))}>
                                Hammasi keldi
                            </Button>
                            <Button type="primary" size="large" icon={<SaveOutlined />} loading={saving} onClick={saveAttendance}
                                disabled={!attendance?.students?.length}>
                                {attendanceDirty || !attendance?.saved ? "Yo'qlamani saqlash" : "Saqlangan"}
                            </Button>
                        </Space>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
                        {Object.entries(STATUS_META).map(([key, meta]) => (
                            <div key={key} style={{ background: meta.tint, color: meta.color, borderRadius: 10, padding: "6px 14px", fontWeight: 600 }}>
                                {meta.label}: <span style={{ fontSize: 16 }}>{attendanceCounts[key]}</span>
                            </div>
                        ))}
                        {attendance && (attendance.saved && !attendanceDirty
                            ? <Tag color="success" style={{ alignSelf: "center" }}>Bu kun yo'qlamasi saqlangan</Tag>
                            : <Tag color="orange" style={{ alignSelf: "center" }}>{attendance.saved ? "Saqlanmagan o'zgarishlar bor" : "Bu kun yo'qlama hali qilinmagan"}</Tag>)}
                    </div>
                    <Table rowKey="student_id" columns={attendanceColumns} dataSource={attendance?.students || []} loading={loading} pagination={false} size="small"
                        scroll={{ x: "max-content" }}
                        locale={{ emptyText: "Bu sinfda hali o'quvchi yo'q" }} />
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
                                options={terms.map((t) => ({
                                    value: t.id,
                                    label: `${t.name} (${dayjs(t.start_date).format("DD.MM")}–${dayjs(t.end_date).format("DD.MM")})${t.is_closed ? " · yopilgan" : todayIso >= t.start_date && todayIso <= t.end_date ? " · hozirgi" : ""}`,
                                }))} />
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
                        message="Chorak bahosi — shu chorakdagi kundalik baholarning o'rtachasi, yillik baho — chorak baholarining o'rtachasi. Ular avtomatik hisoblanadi, qo'lda o'zgartirilmaydi. Chorak yopilganda baho qulflanadi." />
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
                ? (isHomeroom ? "Sinf rahbari: yo'qlama, barcha fanlar baholari va sinf hisoboti" : "Fan o'qituvchisi: yo'qlama va o'z faningizdan baho qo'yasiz")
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
