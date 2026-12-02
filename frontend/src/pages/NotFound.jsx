import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowUpRight, Building2, Home, KeyRound, LifeBuoy, LogIn, Tag } from 'lucide-react';
import PublicRoot from '../components/public/PublicRoot';
import AiBuddy from '../components/public/AiBuddy';
import { SUPPORT_EMAIL } from '../components/public/Footer';
import HomeNav from './public/home/HomeNav';
import { usePageMeta } from '../seo';
import '../styles/home.css';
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

/* "4 [Edu] 4": the robot stands in for the zero */
const Code = ({ mood, small = false }) => (
    <div className={`nf-code${small ? ' nf-code--sm' : ''}`} aria-hidden="true">
        <span>4</span>
        <span className="nf-code__zero"><AiBuddy mood={mood} /></span>
        <span>4</span>
    </div>
);

/*
 * 404. Full page: the landing page's header and dark palette, the missing address,
 * a speech bubble from Edu and links to where people usually want to go.
 * `inPanel`: a compact card inside a signed-in panel, keeping its sidebar.
 */
export default function NotFound({ inPanel = false }) {
    const { t } = useTranslation();
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const mood = useEduMood();
    usePageMeta({ title: t('pub.seo.notFound.title'), noindex: true });
    const canGoBack = typeof window !== 'undefined' && window.history.length > 1;

    if (inPanel) {
        const panelHome = `/${pathname.split('/')[1] || ''}`;
        return (
            <section className="nf-panel" aria-labelledby="nf-title">
                <div className="nf-panel__glow" aria-hidden="true" />
                <Code mood={mood} small />
                <h2 id="nf-title">{t('pub.notFound.panelTitle')}</h2>
                <p>{t('pub.notFound.panelSub')}</p>
                <code className="nf-path" title={pathname}>{pathname}</code>
                <div className="nf-actions">
                    <Link to={panelHome} className="nf-btn nf-btn--primary"><Home size={17} aria-hidden="true" />{t('pub.notFound.panelHome')}</Link>
                    {canGoBack && (
                        <button type="button" className="nf-btn nf-btn--ghost" onClick={() => navigate(-1)}>
                            <ArrowLeft size={17} aria-hidden="true" />{t('pub.notFound.back')}
                        </button>
                    )}
                </div>
            </section>
        );
    }

    const links = [
        { to: '/#pricing', icon: Tag, title: t('pub.notFound.links.pricing'), sub: t('pub.notFound.links.pricingSub') },
        { to: '/register-center', icon: Building2, title: t('pub.notFound.links.register'), sub: t('pub.notFound.links.registerSub') },
        { to: '/forgot-password', icon: KeyRound, title: t('pub.notFound.links.forgot'), sub: t('pub.notFound.links.forgotSub') },
        { href: `mailto:${SUPPORT_EMAIL}`, icon: LifeBuoy, title: t('pub.notFound.links.support'), sub: SUPPORT_EMAIL },
    ];

    return (
        <PublicRoot className="hm nf" data-theme="dark">
            <HomeNav />
            <main className="nf-main" id="main" tabIndex={-1}>
                <div className="nf-bubble" key={mood} role="status">
                    <span className="nf-bubble__name">{t('pub.login.buddy.name')}</span>
                    <p>{mood === 'oops' ? t('pub.notFound.eduOops') : t('pub.notFound.eduIdle')}</p>
                </div>
                <Code mood={mood} />

                <h1>{t('pub.notFound.title')}</h1>
                <p className="nf-sub">{t('pub.notFound.sub')}</p>
                <code className="nf-path" title={pathname}>{pathname}</code>

                <div className="nf-actions">
                    <Link to="/" className="nf-btn nf-btn--primary"><Home size={17} aria-hidden="true" />{t('pub.notFound.home')}</Link>
                    <Link to="/login" className="nf-btn nf-btn--ghost"><LogIn size={17} aria-hidden="true" />{t('pub.notFound.login')}</Link>
                    {canGoBack && (
                        <button type="button" className="nf-btn nf-btn--ghost" onClick={() => navigate(-1)}>
                            <ArrowLeft size={17} aria-hidden="true" />{t('pub.notFound.back')}
                        </button>
                    )}
                </div>

                <nav className="nf-links" aria-label={t('pub.notFound.linksTitle')}>
                    <h2>{t('pub.notFound.linksTitle')}</h2>
                    <ul>
                        {links.map(({ to, href, icon: Icon, title, sub }) => {
                            const body = (
                                <>
                                    <span className="nf-link__icon" aria-hidden="true"><Icon size={18} /></span>
                                    <span className="nf-link__text"><strong>{title}</strong><small>{sub}</small></span>
                                    <ArrowUpRight className="nf-link__go" size={16} aria-hidden="true" />
                                </>
                            );
                            return (
                                <li key={title}>
                                    {to ? <Link to={to} className="nf-link">{body}</Link> : <a href={href} className="nf-link">{body}</a>}
                                </li>
                            );
                        })}
                    </ul>
                </nav>
            </main>
        </PublicRoot>
    );
}
