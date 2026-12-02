import React, { useState } from 'react';
import { Button, Form, Input, InputNumber, Segmented, Select, message } from 'antd';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Copy, Eye, EyeOff, Printer, Sparkles, Wand2 } from 'lucide-react';
import axiosClient from '../../api/axiosClient';
import { aiErrorMessage } from '../../api/aiErrors';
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
        </div>
    );
}
