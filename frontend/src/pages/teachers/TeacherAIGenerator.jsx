import React, { useState } from 'react';
import { Button, Checkbox, Form, Input, InputNumber, Modal, Segmented, Select, message } from 'antd';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Copy, Eye, EyeOff, FileCheck2, Printer, Send, Sparkles, Wand2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import axiosClient from '../../api/axiosClient';
import { aiErrorMessage } from '../../api/aiErrors';
import { apiError, localizedName } from '../../utils/format';
import { saveAsExam } from './aiToExam';
import { EXAMS_ENABLED } from '../../constants/features';
import '../../styles/ai.css';

const LANGS = [
    { value: 'uz', label: "O'zbekcha" },
    { value: 'uz-Cyrl', label: 'Ўзбекча' },
    { value: 'ru', label: 'Русский' },
    { value: 'en', label: 'English' },
];

// Plain-text version of the set, for pasting into a chat, document or exam
const asText = (result, withAnswers, t) => [
    result.title,
    '',
    ...result.items.flatMap((item, i) => [
        `${i + 1}. ${item.question}`,
        ...(item.options || []).map((o, j) => `   ${String.fromCharCode(65 + j)}) ${o}`),
        ...(withAnswers ? [`   ${t('ui.ai.answer')}: ${item.answer}`] : []),
        '',
    ]),
].join('\n');

export default function TeacherAIGenerator() {
    const { t, i18n } = useTranslation();
    const [form] = Form.useForm();
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState(null);
    const [showAnswers, setShowAnswers] = useState(true);
    // "Save as exam" / "Send to group": publish = false keeps a draft, true publishes to the group
    const [examDialog, setExamDialog] = useState(null);
    const [examForm] = Form.useForm();
    const [groups, setGroups] = useState([]);
    const [subjects, setSubjects] = useState([]);
    const [saving, setSaving] = useState(false);
    // "Send to group" while exams are switched off: the task goes to the group's chat, where students see it
    const [chatDialog, setChatDialog] = useState(false);
    const [chatForm] = Form.useForm();
    const navigate = useNavigate();

    const openExamDialog = async (publish) => {
        setExamDialog({ publish });
        examForm.resetFields();
        try {
            const [g, s] = await Promise.all([axiosClient.get('/teacher/groups'), axiosClient.get('/subjects/')]);
            setGroups(g.data || []);
            setSubjects(s.data || []);
        } catch { /* the selects stay empty; saving reports the reason */ }
    };

    const submitExam = async ({ group_id, subject_id }) => {
        setSaving(true);
        try {
            await saveAsExam(result, { subjectId: subject_id, groupId: group_id, publish: examDialog.publish });
            message.success(examDialog.publish ? t('ui.ai.sentToGroup') : t('ui.ai.savedAsExam'));
            setExamDialog(null);
        } catch (err) {
            message.error(apiError(err, t('ui.common.xatolik')));
        } finally {
            setSaving(false);
        }
    };

    const openChatDialog = async () => {
        setChatDialog(true);
        chatForm.resetFields();
        try {
            const { data } = await axiosClient.get('/teacher/groups');
            setGroups(data || []);
        } catch { /* the select stays empty; sending reports the reason */ }
    };

    const sendToGroupChat = async ({ group_id, with_answers }) => {
        setSaving(true);
        try {
            // Listing conversations also creates any missing group chat of the teacher's groups
            const { data: chats } = await axiosClient.get('/messaging/conversations');
            let chat = (chats || []).find((c) => c.group_id === group_id);
            if (!chat) chat = (await axiosClient.post(`/messaging/groups/${group_id}/conversation`)).data;
            const kind = result.kind === 'test' ? t('ui.ai.kindTest') : t('ui.ai.kindHomework');
            await axiosClient.post(`/messaging/conversations/${chat.id}/messages`, {
                content: `📝 ${kind}\n${asText(result, Boolean(with_answers), t)}`.trim(),
            });
            message.success(t('ui.ai.sentToGroupChat'));
            setChatDialog(false);
        } catch (err) {
            message.error(apiError(err, t('ui.common.xatolik')));
        } finally {
            setSaving(false);
        }
    };

    const generate = async (values) => {
        setLoading(true);
        try {
            const { data } = await axiosClient.post('/ai/questions', values, { timeout: 120000 });
            setResult(data);
        } catch (err) {
            message.error(aiErrorMessage(err, t));
        } finally {
            setLoading(false);
        }
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(asText(result, showAnswers, t));
            message.success(t('ui.ai.copied'));
        } catch { message.error(t('ui.ai.copyFailed')); }
    };

    const defaultLang = LANGS.find((l) => i18n.language?.startsWith(l.value))?.value || 'uz';

    return (
        <div className="ai-page">
            <section className="pn-hero ai-hero">
                <span className="pn-eyebrow"><Sparkles size={14} aria-hidden="true" />{t('ui.ai.teacherEyebrow')}</span>
                <h2>{t('ui.ai.teacherTitle')}</h2>
                <p>{t('ui.ai.teacherSub')}</p>
            </section>

            <div className="ai-grid">
                <section className="pn-card ai-form">
                    <div className="pn-card__head"><h3>{t('ui.ai.settings')}</h3></div>
                    <div className="pn-card__body">
                        <Form form={form} layout="vertical" onFinish={generate} requiredMark={false}
                            initialValues={{ kind: 'homework', count: 10, difficulty: 'mixed', language: defaultLang }}>
                            <Form.Item name="kind" label={t('ui.ai.kind')}>
                                <Segmented block options={[
                                    { value: 'homework', label: t('ui.ai.kindHomework') },
                                    { value: 'test', label: t('ui.ai.kindTest') },
                                ]} />
                            </Form.Item>
                            <Form.Item name="topic" label={t('ui.ai.topic')} rules={[{ required: true, min: 2, message: t('ui.ai.topicRequired') }]}>
                                <Input placeholder={t('ui.ai.topicHint')} maxLength={300} />
                            </Form.Item>
                            <div className="ai-row">
                                <Form.Item name="subject" label={t('ui.ai.subject')}>
                                    <Input placeholder={t('ui.ai.subjectHint')} maxLength={100} />
                                </Form.Item>
                                <Form.Item name="grade" label={t('ui.ai.grade')}>
                                    <Input placeholder={t('ui.ai.gradeHint')} maxLength={50} />
                                </Form.Item>
                            </div>
                            <div className="ai-row">
                                <Form.Item name="count" label={t('ui.ai.count')}>
                                    <InputNumber min={1} max={30} style={{ width: '100%' }} />
                                </Form.Item>
                                <Form.Item name="difficulty" label={t('ui.ai.difficulty')}>
                                    <Select options={['easy', 'medium', 'hard', 'mixed'].map((v) => ({ value: v, label: t(`ui.ai.diff_${v}`) }))} />
                                </Form.Item>
                            </div>
                            <Form.Item name="language" label={t('ui.ai.language')}>
                                <Select options={LANGS} />
                            </Form.Item>
                            <Form.Item name="notes" label={t('ui.ai.notes')}>
                                <Input.TextArea rows={3} maxLength={500} placeholder={t('ui.ai.notesHint')} />
                            </Form.Item>
                            <Button type="primary" htmlType="submit" size="large" block loading={loading} icon={<Wand2 size={17} />}>
                                {loading ? t('ui.ai.generating') : t('ui.ai.generate')}
                            </Button>
                        </Form>
                    </div>
                </section>

                <section className="pn-card ai-result" aria-live="polite">
                    {!result && !loading && (
                        <div className="pn-empty ai-empty">
                            <Sparkles size={34} aria-hidden="true" />
                            <strong>{t('ui.ai.emptyTitle')}</strong>
                            <span>{t('ui.ai.emptySub')}</span>
                        </div>
                    )}
                    {loading && (
                        <div className="ai-skeleton" aria-busy="true">
                            {Array.from({ length: 4 }).map((_, i) => <div key={i} />)}
                        </div>
                    )}
                    {result && !loading && (
                        <>
                            <div className="pn-card__head ai-result__head">
                                <div>
                                    <span className="ai-kind">{result.kind === 'test' ? t('ui.ai.kindTest') : t('ui.ai.kindHomework')} · {result.items.length}</span>
                                    <h3>{result.title}</h3>
                                </div>
                                <div className="ai-tools">
                                    <Button icon={showAnswers ? <EyeOff size={15} /> : <Eye size={15} />} onClick={() => setShowAnswers((v) => !v)}>
                                        {showAnswers ? t('ui.ai.hideAnswers') : t('ui.ai.showAnswers')}
                                    </Button>
                                    <Button icon={<Copy size={15} />} onClick={copy}>{t('ui.ai.copy')}</Button>
                                    <Button icon={<Printer size={15} />} onClick={() => window.print()}>{t('ui.ai.print')}</Button>
                                    {EXAMS_ENABLED ? <>
                                        <Button icon={<FileCheck2 size={15} />} onClick={() => openExamDialog(false)}>{t('ui.ai.saveAsExam')}</Button>
                                        <Button type="primary" icon={<Send size={15} />} onClick={() => openExamDialog(true)}>{t('ui.ai.sendToGroup')}</Button>
                                    </> : (
                                        <Button type="primary" icon={<Send size={15} />} onClick={openChatDialog}>{t('ui.ai.sendToGroup')}</Button>
                                    )}
                                </div>
                            </div>
                            <ol className="ai-items">
                                {result.items.map((item, i) => (
                                    <li key={i} className="ai-item">
                                        <div className="ai-item__meta">
                                            <span>{t(`ui.ai.type_${item.type}`, item.type)}</span>
                                            <span className={`ai-diff ai-diff--${item.difficulty}`}>{t(`ui.ai.diff_${item.difficulty}`, item.difficulty)}</span>
                                        </div>
                                        <p className="ai-item__q"><b>{i + 1}.</b> {item.question}</p>
                                        {item.options && (
                                            <ul className="ai-options">
                                                {item.options.map((o, j) => (
                                                    <li key={j} className={showAnswers && o === item.answer ? 'is-correct' : ''}>
                                                        <span>{String.fromCharCode(65 + j)}</span>{o}
                                                        {showAnswers && o === item.answer && <CheckCircle2 size={16} aria-hidden="true" />}
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        {showAnswers && (
                                            <div className="ai-answer">
                                                {!item.options && <p><b>{t('ui.ai.answer')}:</b> {item.answer}</p>}
                                                {item.explanation && <p className="ai-answer__why">{item.explanation}</p>}
                                            </div>
                                        )}
                                    </li>
                                ))}
                            </ol>
                        </>
                    )}
                </section>
            </div>

            <Modal
                open={chatDialog}
                title={t('ui.ai.sendToGroup')}
                okText={t('ui.ai.sendToGroup')}
                confirmLoading={saving}
                onOk={() => chatForm.submit()}
                onCancel={() => setChatDialog(false)}
                destroyOnHidden
            >
                <Form form={chatForm} layout="vertical" onFinish={sendToGroupChat} style={{ paddingTop: 8 }} initialValues={{ with_answers: false }}>
                    <Form.Item name="group_id" label={t('ui.common.guruh')} rules={[{ required: true, message: t('ui.ai.chooseGroup') }]}>
                        <Select placeholder={t('ui.ai.chooseGroup')} options={groups.map((g) => ({ value: g.id, label: g.name }))} />
                    </Form.Item>
                    <Form.Item name="with_answers" valuePropName="checked" style={{ marginBottom: 8 }}>
                        <Checkbox>{t('ui.ai.includeAnswers')}</Checkbox>
                    </Form.Item>
                    <p style={{ margin: 0, color: 'var(--pn-muted)' }}>
                        {t('ui.ai.groupChatNote')} <a onClick={() => navigate('/teacher/chat')}>{t('menu.messages')}</a>
                    </p>
                </Form>
            </Modal>

            <Modal
                open={!!examDialog}
                title={examDialog?.publish ? t('ui.ai.sendToGroup') : t('ui.ai.saveAsExam')}
                okText={examDialog?.publish ? t('ui.ai.sendToGroup') : t('ui.ai.saveAsExam')}
                confirmLoading={saving}
                onOk={() => examForm.submit()}
                onCancel={() => setExamDialog(null)}
                destroyOnHidden
            >
                <Form form={examForm} layout="vertical" onFinish={submitExam} style={{ paddingTop: 8 }}
                    onValuesChange={(changed) => {
                        // Picking a group fills in its subject
                        const g = groups.find((x) => x.id === changed.group_id);
                        if (g?.subject_id) examForm.setFieldValue('subject_id', g.subject_id);
                    }}>
                    <Form.Item name="group_id" label={t('ui.common.guruh')}
                        rules={examDialog?.publish ? [{ required: true, message: t('ui.ai.chooseGroup') }] : []}>
                        <Select allowClear placeholder={t('ui.ai.chooseGroup')}
                            options={groups.map((g) => ({ value: g.id, label: g.name }))} />
                    </Form.Item>
                    <Form.Item name="subject_id" label={t('ui.common.fan')} rules={[{ required: true, message: t('ui.common.fanni_tanlang') }]}>
                        <Select placeholder={t('ui.common.fanni_tanlang')}
                            options={subjects.map((s) => ({ value: s.id, label: localizedName(s) }))} />
                    </Form.Item>
                    <p style={{ margin: 0, color: 'var(--pn-muted)' }}>
                        {t('ui.ai.examNote', { n: result?.items?.length || 0 })} <Link to="/teacher/exams">{t('ui.ai.openExams')}</Link>
                    </p>
                </Form>
            </Modal>
        </div>
    );
}
