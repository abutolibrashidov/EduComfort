import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, RotateCcw } from 'lucide-react';
import EduMark from '../../components/ai/EduMark';
import Reply from '../../components/ai/Reply';
import { useTutorChat } from '../../components/ai/useTutorChat';
import '../../styles/ai.css';

export default function StudentAITutor() {
    const { t } = useTranslation();
    const { user, messages, busy, error, send: sendText, reset } = useTutorChat();
    const [draft, setDraft] = useState('');
    const endRef = useRef(null);
    const inputRef = useRef(null);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, [messages, busy]);

    const send = async (text) => {
        const content = text ?? draft;
        setDraft('');
        await sendText(content);
        inputRef.current?.focus();
    };

    const suggestions = t('ui.ai.suggestions', { returnObjects: true });

    return (
        <div className="ai-page ai-chat">
            <div className="ai-chat__scroll">
                {messages.length === 0 ? (
                    <div className="ai-welcome">
                        <span className="ai-welcome__badge"><EduMark size={44} /></span>
                        <h2>{t('ui.ai.tutorHello', { name: user?.first_name || '' })}</h2>
                        <p>{t('ui.ai.tutorSub')}</p>
                        {Array.isArray(suggestions) && (
                            <div className="ai-suggest">
                                {suggestions.map((s) => (
                                    <button key={s} type="button" onClick={() => send(s)}>{s}</button>
                                ))}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="ai-thread">
                        {messages.map((m, i) => (
                            <div key={i} className={`ai-msg ai-msg--${m.role}`}>
                                {m.role === 'assistant' && <span className="ai-msg__avatar"><EduMark size={24} /></span>}
                                <div className="ai-msg__bubble">{m.role === 'assistant' ? <Reply text={m.text} /> : m.text}</div>
                            </div>
                        ))}
                        {busy && (
                            <div className="ai-msg ai-msg--assistant">
                                <span className="ai-msg__avatar"><EduMark size={24} /></span>
                                <div className="ai-msg__bubble ai-typing" aria-label={t('ui.ai.thinking')}><i /><i /><i /></div>
                            </div>
                        )}
                        {error && <div className="ai-error" role="alert">{error}</div>}
                    </div>
                )}
                <div ref={endRef} />
            </div>

            <form className="ai-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
                {messages.length > 0 && (
                    <button type="button" className="ai-composer__reset" onClick={reset}
                        title={t('ui.ai.newChat')} aria-label={t('ui.ai.newChat')}>
                        <RotateCcw size={17} />
                    </button>
                )}
                <textarea
                    ref={inputRef}
                    rows={1}
                    value={draft}
                    maxLength={4000}
                    placeholder={t('ui.ai.askPlaceholder')}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                    aria-label={t('ui.ai.askPlaceholder')}
                />
                <button type="submit" className="ai-composer__send" disabled={!draft.trim() || busy} aria-label={t('ui.ai.send')}>
                    <ArrowUp size={19} strokeWidth={2.4} />
                </button>
            </form>
            <p className="ai-disclaimer">{t('ui.ai.disclaimer')}</p>
        </div>
    );
}
