import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowUp, LoaderCircle, MessageSquarePlus, MessagesSquare, Search, Users, X } from 'lucide-react';
import axiosClient from '../../api/axiosClient';
import { getCurrentUser } from '../../api/auth';
import { useDateFormat } from '../panel/Dash';
import '../../styles/chat.css';

const LIST_POLL_MS = 10000;
const THREAD_POLL_MS = 4000;

// SQLite hands back UTC timestamps without a zone; treat those as UTC.
const toDate = (v) => (v ? new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : `${v}Z`) : null);
const sameDay = (a, b) => a && b && a.toDateString() === b.toDateString();
const hhmm = (d) => (d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '');

const initialsOf = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

// A stable soft colour per person, so avatars are easy to tell apart.
const HUES = ['indigo', 'amber', 'green', 'rose', 'sky', 'violet'];
const hueOf = (key) => HUES[Math.abs(String(key).split('').reduce((h, c) => h * 31 + c.charCodeAt(0), 7)) % HUES.length];

const Avatar = ({ name, src, group, hueKey, size = 'md' }) => (
    <span className={`ch-avatar ch-avatar--${size} ch-hue--${group ? 'indigo' : hueOf(hueKey ?? name)}`} aria-hidden="true">
        {group ? <Users size={size === 'sm' ? 15 : 18} /> : src ? <img src={src} alt="" /> : initialsOf(name)}
    </span>
);

/*
 * Teacher <-> student messaging: conversation list on the left, the open chat on the right.
 * Students see their teachers as contacts, teachers see their students; group chats appear automatically.
 */
// Case-, space- and apostrophe-insensitive text for search (o'/o‘/oʻ all match)
const normalize = (v) => String(v ?? '').toLowerCase().replace(/[‘’ʻʼ'`]/g, '').replace(/\s+/g, ' ').trim();

export default function ChatPage() {
    const { t } = useTranslation();
    const fmt = useDateFormat();
    const me = getCurrentUser();
    const isStudent = me?.role === 'student';

    const [conversations, setConversations] = useState([]);
    const [listLoading, setListLoading] = useState(true);
    const [listError, setListError] = useState(false);
    const [query, setQuery] = useState('');
    const [activeId, setActiveId] = useState(null);
    const [messages, setMessages] = useState([]);
    const [threadLoading, setThreadLoading] = useState(false);
    const [draft, setDraft] = useState('');
    const [sending, setSending] = useState(false);
    const [sendError, setSendError] = useState('');
    const [picker, setPicker] = useState(false);
    const [contacts, setContacts] = useState(null);
    const [contactQuery, setContactQuery] = useState('');
    const [opening, setOpening] = useState(null);
    const endRef = useRef(null);
    const inputRef = useRef(null);

    const loadList = useCallback(async () => {
        try {
            const { data } = await axiosClient.get('/messaging/conversations');
            setConversations(data);
            setListError(false);
        } catch {
            setListError(true);
        } finally {
            setListLoading(false);
        }
    }, []);

    const loadThread = useCallback(async (id) => {
        try {
            const { data } = await axiosClient.get(`/messaging/conversations/${id}/messages`, { params: { limit: 100 } });
            setMessages((prev) => (prev.length === data.length && prev[prev.length - 1]?.id === data[data.length - 1]?.id ? prev : data));
        } catch { /* keep what is on screen; the next poll retries */ }
    }, []);

    useEffect(() => {
        loadList();
        const timer = setInterval(loadList, LIST_POLL_MS);
        return () => clearInterval(timer);
    }, [loadList]);

    useEffect(() => {
        if (!activeId) return undefined;
        setMessages([]);
        setThreadLoading(true);
        loadThread(activeId).finally(() => setThreadLoading(false));
        const timer = setInterval(() => loadThread(activeId), THREAD_POLL_MS);
        // Opening a chat marks it read on the server; mirror that in the list right away
        setConversations((list) => list.map((c) => (c.id === activeId ? { ...c, unread_count: 0 } : c)));
        return () => clearInterval(timer);
    }, [activeId, loadThread]);

    useEffect(() => {
        endRef.current?.scrollIntoView({ block: 'end' });
    }, [messages]);

    const openPicker = async () => {
        setPicker(true);
        if (contacts) return;
        try {
            const { data } = await axiosClient.get('/messaging/contacts');
            setContacts(data);
        } catch {
            setContacts([]);
        }
    };

    const startChat = async (contact) => {
        const existing = conversations.find((c) => c.type === 'private' && c.other_user_id === contact.id);
        if (existing) {
            setActiveId(existing.id);
            setPicker(false);
            return;
        }
        setOpening(contact.id);
        try {
            const { data } = await axiosClient.post('/messaging/conversations/private', { participant_id: contact.id });
            await loadList();
            setActiveId(data.id);
            setPicker(false);
        } catch {
            setSendError(t('pub.chat.openFailed'));
        } finally {
            setOpening(null);
        }
    };

    const send = async (e) => {
        e?.preventDefault();
        const content = draft.trim();
        if (!content || sending || !activeId) return;
        setSending(true);
        setSendError('');
        try {
            const { data } = await axiosClient.post(`/messaging/conversations/${activeId}/messages`, { content });
            setMessages((m) => [...m, data]);
            setDraft('');
            setConversations((list) => [
                ...list.filter((c) => c.id === activeId).map((c) => ({ ...c, last_message: content, last_message_time: data.created_at })),
                ...list.filter((c) => c.id !== activeId),
            ]);
        } catch {
            setSendError(t('pub.chat.sendFailed'));
        } finally {
            setSending(false);
            inputRef.current?.focus();
        }
    };

    const onKeyDown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) send(e);
    };

    const filtered = useMemo(() => {
        const q = normalize(query);
        if (!q) return conversations;
        return conversations.filter((c) => [c.display_name, c.last_message, c.last_message_sender].some((v) => normalize(v).includes(q)));
    }, [conversations, query]);

    const shownContacts = useMemo(() => {
        const q = normalize(contactQuery);
        return (contacts || []).filter((c) => !q || [c.name, ...(c.groups || [])].some((v) => normalize(v).includes(q)));
    }, [contacts, contactQuery]);

    const active = conversations.find((c) => c.id === activeId);
    const roleName = (role) => t(`pub.chat.roles.${role}`, { defaultValue: '' });

    const listTime = (v) => {
        const d = toDate(v);
        if (!d) return '';
        return sameDay(d, new Date()) ? hhmm(d) : fmt(d, { day: 'numeric', month: 'short' });
    };

    return (
        <div className={`ch${activeId || picker ? ' is-thread' : ''}`}>
            <aside className="ch-list" aria-label={t('pub.chat.title')}>
                <div className="ch-list__head">
                    <h2>{t('pub.chat.title')}</h2>
                    <button type="button" className="ch-new" onClick={openPicker}>
                        <MessageSquarePlus size={17} aria-hidden="true" />
                        <span>{isStudent ? t('pub.chat.writeTeacher') : t('pub.chat.writeStudent')}</span>
                    </button>
                </div>
                <label className="ch-search">
                    <Search size={16} aria-hidden="true" />
                    <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('pub.chat.search')} aria-label={t('pub.chat.search')} />
                </label>

                <ul className="ch-convs">
                    {listLoading && [0, 1, 2, 3].map((i) => <li key={i} className="ch-skel" aria-hidden="true" />)}
                    {!listLoading && listError && <li className="ch-empty">{t('pub.chat.loadFailed')}</li>}
                    {!listLoading && !listError && filtered.length === 0 && (
                        <li className="ch-empty">
                            <MessagesSquare size={28} aria-hidden="true" />
                            <p>{query ? t('pub.chat.noMatches') : t('pub.chat.noChats')}</p>
                        </li>
                    )}
                    {filtered.map((c) => {
                        const isGroup = c.type === 'group';
                        return (
                            <li key={c.id}>
                                <button type="button" className={`ch-conv${c.id === activeId ? ' is-active' : ''}`} onClick={() => { setPicker(false); setActiveId(c.id); }}>
                                    <Avatar name={c.display_name} src={c.display_avatar} group={isGroup} hueKey={c.other_user_id} />
                                    <span className="ch-conv__body">
                                        <span className="ch-conv__top">
                                            <strong>{c.display_name}</strong>
                                            <time>{listTime(c.last_message_time)}</time>
                                        </span>
                                        <span className="ch-conv__bottom">
                                            <span className="ch-conv__last">
                                                {c.last_message
                                                    ? <>{isGroup && c.last_message_sender && <b>{c.last_message_sender.split(' ')[0]}: </b>}{c.last_message}</>
                                                    : <i>{isGroup ? t('pub.chat.groupChat') : roleName(c.other_user_role) || t('pub.chat.noMessages')}</i>}
                                            </span>
                                            {c.unread_count > 0 && <span className="ch-badge">{c.unread_count > 99 ? '99+' : c.unread_count}</span>}
                                        </span>
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </aside>

            <section className="ch-pane">
                {picker ? (
                    <div className="ch-picker">
                        <header className="ch-pane__head">
                            <button type="button" className="ch-icon" onClick={() => setPicker(false)} aria-label={t('pub.chat.back')}><ArrowLeft size={18} /></button>
                            <div className="ch-pane__who">
                                <strong>{isStudent ? t('pub.chat.yourTeachers') : t('pub.chat.yourStudents')}</strong>
                                <small>{t('pub.chat.pickHint')}</small>
                            </div>
                            <button type="button" className="ch-icon ch-icon--desk" onClick={() => setPicker(false)} aria-label={t('pub.chat.close')}><X size={18} /></button>
                        </header>
                        <div className="ch-picker__search">
                            <label className="ch-search">
                                <Search size={16} aria-hidden="true" />
                                <input autoFocus value={contactQuery} onChange={(e) => setContactQuery(e.target.value)} placeholder={t('pub.chat.searchPeople')} aria-label={t('pub.chat.searchPeople')} />
                            </label>
                        </div>
                        <ul className="ch-people">
                            {!contacts && [0, 1, 2].map((i) => <li key={i} className="ch-skel" aria-hidden="true" />)}
                            {contacts && shownContacts.length === 0 && (
                                <li className="ch-empty"><p>{contactQuery ? t('pub.chat.noMatches') : isStudent ? t('pub.chat.noTeachers') : t('pub.chat.noStudents')}</p></li>
                            )}
                            {shownContacts.map((p) => (
                                <li key={p.id}>
                                    <button type="button" className="ch-person" onClick={() => startChat(p)} disabled={opening === p.id}>
                                        <Avatar name={p.name} src={p.avatar} hueKey={p.id} />
                                        <span className="ch-person__body">
                                            <strong>{p.name}</strong>
                                            <small>{[roleName(p.role), ...p.groups].filter(Boolean).join(' · ')}</small>
                                        </span>
                                        {opening === p.id ? <LoaderCircle size={18} className="ch-spin" /> : <span className="ch-person__go">{t('pub.chat.write')}</span>}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                ) : !active ? (
                    <div className="ch-welcome">
                        <span className="ch-welcome__icon"><MessagesSquare size={30} /></span>
                        <h3>{t('pub.chat.welcomeTitle')}</h3>
                        <p>{isStudent ? t('pub.chat.welcomeStudent') : t('pub.chat.welcomeTeacher')}</p>
                        <button type="button" className="ch-primary" onClick={openPicker}>
                            <MessageSquarePlus size={17} aria-hidden="true" />
                            {isStudent ? t('pub.chat.writeTeacher') : t('pub.chat.writeStudent')}
                        </button>
                    </div>
                ) : (
                    <>
                        <header className="ch-pane__head">
                            <button type="button" className="ch-icon" onClick={() => setActiveId(null)} aria-label={t('pub.chat.back')}><ArrowLeft size={18} /></button>
                            <Avatar name={active.display_name} src={active.display_avatar} group={active.type === 'group'} hueKey={active.other_user_id} size="sm" />
                            <div className="ch-pane__who">
                                <strong>{active.display_name}</strong>
                                <small>{active.type === 'group' ? t('pub.chat.members', { count: active.participant_count || 0 }) : roleName(active.other_user_role)}</small>
                            </div>
                        </header>

                        <div className="ch-thread" aria-live="polite">
                            {threadLoading && <div className="ch-thread__loading"><LoaderCircle size={22} className="ch-spin" /></div>}
                            {!threadLoading && messages.length === 0 && (
                                <div className="ch-thread__empty">{t('pub.chat.startHint')}</div>
                            )}
                            {messages.map((m, i) => {
                                const d = toDate(m.created_at);
                                const prev = messages[i - 1];
                                const prevD = prev && toDate(prev.created_at);
                                const mine = m.sender_id === me?.id;
                                const newDay = !sameDay(d, prevD);
                                const firstOfRun = newDay || prev?.sender_id !== m.sender_id;
                                return (
                                    <Fragment key={m.id}>
                                        {newDay && <div className="ch-day"><span>{sameDay(d, new Date()) ? t('pub.chat.today') : fmt(d, { day: 'numeric', month: 'long' })}</span></div>}
                                        <div className={`ch-msg${mine ? ' is-mine' : ''}${firstOfRun ? ' is-first' : ''}`}>
                                            {!mine && active.type === 'group' && firstOfRun && <span className="ch-msg__who">{m.sender_name}</span>}
                                            <div className="ch-msg__bubble">
                                                <span className="ch-msg__text">{m.content}</span>
                                                <time>{hhmm(d)}</time>
                                            </div>
                                        </div>
                                    </Fragment>
                                );
                            })}
                            <div ref={endRef} />
                        </div>

                        <form className="ch-compose" onSubmit={send}>
                            {sendError && <p className="ch-compose__error" role="alert">{sendError}</p>}
                            <div className="ch-compose__row">
                                <textarea
                                    ref={inputRef}
                                    rows={1}
                                    value={draft}
                                    onChange={(e) => setDraft(e.target.value)}
                                    onKeyDown={onKeyDown}
                                    placeholder={t('pub.chat.placeholder')}
                                    aria-label={t('pub.chat.placeholder')}
                                    maxLength={4000}
                                />
                                <button type="submit" className="ch-send" disabled={!draft.trim() || sending} aria-label={t('pub.chat.send')}>
                                    {sending ? <LoaderCircle size={18} className="ch-spin" /> : <ArrowUp size={19} strokeWidth={2.4} />}
                                </button>
                            </div>
                        </form>
                    </>
                )}
            </section>
        </div>
    );
}
