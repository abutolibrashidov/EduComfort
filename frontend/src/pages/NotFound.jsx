import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Home } from 'lucide-react';
import AiBuddy from '../components/public/AiBuddy';
import { usePageMeta } from '../seo';
import '../styles/notfound.css';

/* Edu is upset for a moment, then calms down and follows the pointer around. */
const useEduMood = () => {
    const [mood, setMood] = useState('oops');
    useEffect(() => {
        const id = setTimeout(() => setMood('idle'), 2600);
        return () => clearTimeout(id);
    }, []);
    return mood;
};

/*
 * 404. Always the whole screen, from any address: no sidebar, no top bar, just the
 * "4 [Edu] 4" code, one line of text and a single button home.
 * `inPanel`: the address is under a signed-in panel, so "home" is that panel's start page.
 * Inside a panel it is portalled over the panel frame, so the sidebar never shows through.
 */
export default function NotFound({ inPanel = false }) {
    const { t } = useTranslation();
    const { pathname } = useLocation();
    const mood = useEduMood();
    usePageMeta({ title: t('pub.seo.notFound.title'), noindex: true });

    const home = inPanel ? `/${pathname.split('/')[1] || ''}` : '/';

    const page = (
        <div className="nf" role="main" id="main">
            <div className="nf-aurora" aria-hidden="true"><span /><span /><span /></div>
            <div className="nf-grid" aria-hidden="true" />

            <section className="nf-card" aria-labelledby="nf-title">
                <div className="nf-bubble" key={mood} role="status">
                    <span className="nf-bubble__name">{t('pub.login.buddy.name')}</span>
                    <p>{mood === 'oops' ? t('pub.notFound.eduOops') : t('pub.notFound.eduIdle')}</p>
                </div>
                <div className="nf-code" aria-hidden="true">
                    <span>4</span>
                    <span className="nf-code__zero"><AiBuddy mood={mood} /></span>
                    <span>4</span>
                </div>
                <h1 id="nf-title">{inPanel ? t('pub.notFound.panelTitle') : t('pub.notFound.title')}</h1>
                <p className="nf-sub">{inPanel ? t('pub.notFound.panelSub') : t('pub.notFound.sub')}</p>
                <code className="nf-path" title={pathname}>{pathname}</code>
                <Link to={home} className="nf-btn" autoFocus>
                    <Home size={18} aria-hidden="true" />{t('pub.notFound.goHome')}
                </Link>
            </section>
        </div>
    );

    return inPanel && typeof document !== 'undefined' ? createPortal(page, document.body) : page;
}
