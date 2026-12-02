import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUp, Maximize2, RotateCcw, ShieldAlert, X } from 'lucide-react';
import EduMark from './EduMark';
import Reply from './Reply';
import { useTutorChat } from './useTutorChat';
import '../../styles/ai-launcher.css';

/*
 * Edu, the AI tutor, waiting in the bottom-right corner of the panel.
 * A click opens a small chat window (the same conversation as the full AI page),
 * with a standing notice that the user is talking to an AI that can make mistakes.
 */
export default function AiLauncher({ fullPath, kind = 'tutor' }) {
    const { t } = useTranslation();
    // Teachers get an assistant that drafts tests and tasks; students get the tutor
    const isAssistant = kind === 'assistant';
    const copy = (key) => t(isAssistant ? `pub.aiLauncher.assistant.${key}` : `pub.aiLauncher.${key}`);
    const { pathname } = useLocation();
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState('');
    const { user, messages, busy, error, send, reset } = useTutorChat(kind);
    const endRef = useRef(null);
    const inputRef = useRef(null);
    const buttonRef = useRef(null);

    useEffect(() => { if (open) endRef.current?.scrollIntoView({ block: 'end' }); }, [open, messages, busy]);
    useEffect(() => {
        if (!open) return undefined;
        const id = setTimeout(() => inputRef.current?.focus(), 250);
        const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
        window.addEventListener('keydown', onKey);
        return () => { clearTimeout(id); window.removeEventListener('keydown', onKey); };
    }, [open]);

    // The full AI page already is the chat; on Messages the button would cover the send button
    if ((fullPath && pathname.startsWith(fullPath)) || /\/(chat|messages|messaging)(\/|$)/.test(pathname)) return null;

    const submit = async (text) => {
        const content = text ?? draft;
        if (!content.trim()) return;
        setDraft('');
        await send(content);
        inputRef.current?.focus();
    };
    const suggestions = t(isAssistant ? 'pub.aiLauncher.assistant.suggestions' : 'ui.ai.suggestions', { returnObjects: true });

    return (
        <>
            <AnimatePresence>
                {open && (
                    <motion.section
                        className="ail-window"
                        role="dialog"
                        aria-label={copy('title')}
                        initial={{ opacity: 0, y: 16, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 12, scale: 0.97 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    >
                        <header className="ail-head">
                            <span className="ail-head__avatar"><EduMark size={30} /></span>
                            <div className="ail-head__who">
                                <strong>{copy('title')}</strong>
                                <small><i aria-hidden="true" />{busy ? t('ui.ai.thinking') : t('pub.aiLauncher.online')}</small>
                            </div>
                            {messages.length > 0 && (
                                <button type="button" className="ail-icon" onClick={reset} title={t('ui.ai.newChat')} aria-label={t('ui.ai.newChat')}>
                                    <RotateCcw size={16} />
                                </button>
                            )}
                            {fullPath && (
                                <Link to={fullPath} className="ail-icon" onClick={() => setOpen(false)} title={t('pub.aiLauncher.expand')} aria-label={t('pub.aiLauncher.expand')}>
                                    <Maximize2 size={16} />
                                </Link>
                            )}
                            <button type="button" className="ail-icon" onClick={() => setOpen(false)} aria-label={t('pub.aiLauncher.close')}>
                                <X size={18} />
                            </button>
                        </header>

                        <div className="ail-policy" role="note">
                            <ShieldAlert size={15} aria-hidden="true" />
                            <p><strong>{t('pub.aiLauncher.policyTitle')}</strong> {isAssistant ? copy('disclaimer') : t('ui.ai.disclaimer')}</p>
                        </div>

                        <div className="ail-body">
                            {messages.length === 0 ? (
                                <div className="ail-hello">
                                    <span className="ail-hello__mark"><EduMark size={56} /></span>
                                    <h3>{isAssistant ? t('pub.aiLauncher.assistant.hello', { name: user?.first_name || '' }) : t('ui.ai.tutorHello', { name: user?.first_name || '' })}</h3>
                                    <p>{isAssistant ? copy('sub') : t('ui.ai.tutorSub')}</p>
                                    {Array.isArray(suggestions) && (
                                        <div className="ail-suggest">
                                            {suggestions.slice(0, 3).map((s) => <button key={s} type="button" onClick={() => submit(s)}>{s}</button>)}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="ail-thread">
                                    {messages.map((m, i) => (
                                        <div key={i} className={`ail-msg ail-msg--${m.role}`}>
                                            {m.role === 'assistant' && <span className="ail-msg__avatar"><EduMark size={22} /></span>}
                                            <div className="ail-msg__bubble">{m.role === 'assistant' ? <Reply text={m.text} /> : m.text}</div>
                                        </div>
                                    ))}
                                    {busy && (
                                        <div className="ail-msg ail-msg--assistant">
                                            <span className="ail-msg__avatar"><EduMark size={22} /></span>
                                            <div className="ail-msg__bubble ail-typing" aria-label={t('ui.ai.thinking')}><i /><i /><i /></div>
                                        </div>
                                    )}
                                    {error && <div className="ail-error" role="alert">{error}</div>}
                                </div>
                            )}
                            <div ref={endRef} />
                        </div>

                        <form className="ail-compose" onSubmit={(e) => { e.preventDefault(); submit(); }}>
                            <textarea
                                ref={inputRef}
                                rows={1}
                                value={draft}
                                maxLength={4000}
                                placeholder={isAssistant ? copy('placeholder') : t('ui.ai.askPlaceholder')}
                                aria-label={isAssistant ? copy('placeholder') : t('ui.ai.askPlaceholder')}
                                onChange={(e) => setDraft(e.target.value)}
                                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
                            />
                            <button type="submit" className="ail-send" disabled={!draft.trim() || busy} aria-label={t('ui.ai.send')}>
                                <ArrowUp size={18} strokeWidth={2.4} />
                            </button>
                        </form>
                    </motion.section>
                )}
            </AnimatePresence>

            <button
                ref={buttonRef}
                type="button"
                className={`ail-fab${open ? ' is-open' : ''}`}
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                aria-label={open ? t('pub.aiLauncher.close') : copy('open')}
            >
                <span className="ail-fab__ring" aria-hidden="true" />
                <span className="ail-fab__face">{open ? <X size={24} strokeWidth={2.4} /> : <EduMark size={46} />}</span>
                {!open && <span className="ail-fab__badge" aria-hidden="true">AI</span>}
                {!open && <span className="ail-fab__label" aria-hidden="true">{copy('open')}</span>}
            </button>
        </>
    );
}
