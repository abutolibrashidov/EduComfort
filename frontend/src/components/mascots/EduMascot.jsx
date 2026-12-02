import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import AiBuddy from '../public/AiBuddy';
import { useMascot } from './MascotContext';

// Shared moods from MascotContext -> Edu's own poses
const POSE = { idle: 'idle', watch: 'watch', hide: 'shy', peek: 'peek', think: 'think', oops: 'oops', happy: 'happy' };

// What Edu says while idle / on success depends on the page
const PAGE = (pathname) => {
    if (pathname.startsWith('/register')) return 'register';
    if (pathname.startsWith('/forgot') || pathname.startsWith('/reset')) return 'forgot';
    return 'login';
};

/*
 * Edu, the one EduComfort mascot: the AI robot with a speech bubble.
 * Reads the mood the forms set through MascotContext; waves hello when a page opens.
 * `compact` lays the bubble beside a smaller Edu (phones, above the form card).
 */
export default function EduMascot({ compact = false }) {
    const { t } = useTranslation();
    const { pathname } = useLocation();
    const { mood, look } = useMascot();
    const page = PAGE(pathname);
    // Edu waves for a few seconds each time a different auth page opens
    const [wavedOn, setWavedOn] = useState(null);
    const hello = wavedOn !== page;

    useEffect(() => {
        const id = setTimeout(() => setWavedOn(page), 3200);
        return () => clearTimeout(id);
    }, [page]);

    const pose = mood === 'idle' && hello ? 'hello' : POSE[mood] || 'idle';
    const line = (() => {
        if (pose === 'idle') return t(`pub.login.buddy.idle_${page}`);
        if (pose === 'happy') return t(`pub.login.buddy.happy_${page}`);
        if (pose === 'oops' && page !== 'login') return t('pub.login.buddy.oops_other');
        return t(`pub.login.buddy.${pose}`);
    })();

    return (
        <div className={`edu-mascot${compact ? ' edu-mascot--compact' : ''}`}>
            <div className="edu-mascot__bubble" key={`${pose}-${page}`} role="status" aria-live="polite">
                <span className="edu-mascot__name">{t('pub.login.buddy.name')}</span>
                <p>{line}</p>
            </div>
            <AiBuddy mood={pose} look={(look + 1) / 2} />
        </div>
    );
}
