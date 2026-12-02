import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axiosClient from '../../api/axiosClient';
import { aiErrorMessage } from '../../api/aiErrors';
import { getCurrentUser } from '../../api/auth';

// One history per signed-in user and kind, so a shared browser never shows someone else's chat
const storageKey = (kind, user) => `edu_ai_${kind}_chat:${user?.id ?? 'anon'}`;
// The tutor's "uz" already answers in the familiar o'/g' spelling
const LANG_FOR = (code) => (['uz', 'uz-Cyrl', 'ru', 'en'].includes(code) ? code : 'uz');
const SYNC_EVENT = 'edu-ai-tutor-sync';

const readHistory = (key) => {
    try { return JSON.parse(sessionStorage.getItem(key)) || []; } catch { return []; }
};

/*
 * An AI conversation, shared by the full page (/student/ai) and the floating Edu window:
 * both read and write the same per-user history, so a chat started in one continues in the other.
 * kind: 'tutor' (students: explains and teaches) | 'assistant' (teachers: drafts tests and tasks)
 */
export function useTutorChat(kind = 'tutor') {
    const { t, i18n } = useTranslation();
    const user = getCurrentUser();
    const key = storageKey(kind, user);
    const [messages, setMessagesState] = useState(() => readHistory(key));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const setMessages = (update) => setMessagesState((prev) => {
        const next = typeof update === 'function' ? update(prev) : update;
        try { sessionStorage.setItem(key, JSON.stringify(next.slice(-30))); } catch { /* ignore */ }
        // Tell the other open view (page or floating window) to pick up the change
        setTimeout(() => window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: key })), 0);
        return next;
    });

    useEffect(() => {
        const onSync = (e) => { if (e.detail === key) setMessagesState(readHistory(key)); };
        window.addEventListener(SYNC_EVENT, onSync);
        return () => window.removeEventListener(SYNC_EVENT, onSync);
    }, [key]);

    const send = async (text) => {
        const content = text.trim();
        if (!content || busy) return false;
        const next = [...messages, { role: 'user', text: content }];
        setMessages(next);
        setError('');
        setBusy(true);
        try {
            const { data } = await axiosClient.post(`/ai/${kind}`,
                { messages: next.slice(-20), language: LANG_FOR(i18n.language) }, { timeout: 120000 });
            setMessages((m) => [...m, { role: 'assistant', text: data.reply }]);
        } catch (err) {
            setError(aiErrorMessage(err, t, 'ui.ai.tutorFailed'));
        } finally {
            setBusy(false);
        }
        return true;
    };

    const reset = () => { setMessages([]); setError(''); };

    return { user, messages, busy, error, send, reset };
}
