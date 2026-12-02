import React, { Suspense } from 'react';
import { Link, useLocation, useOutlet } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CalendarCheck, LayoutDashboard, Trophy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import PublicRoot, { SiteLogo } from '../components/public/PublicRoot';
import LanguageMenu from '../components/public/LanguageMenu';
import ThemeToggle from '../components/public/ThemeToggle';
import { MascotProvider } from '../components/mascots/MascotContext';
import EduMascot from '../components/mascots/EduMascot';
import { useMediaQuery } from '../components/public/hooks';
import { usePageMeta } from '../seo';
import '../styles/auth.css';

const PERK_ICONS = [CalendarCheck, LayoutDashboard, Trophy];

/*
 * Shared shell for /login, /register-center, /forgot-password and /reset-password.
 * Desktop: night stage with Edu, the AI helper, on the left; the form card on the right.
 * Phones/tablets: the stage is hidden and a compact Edu greets above the form card.
 */
const AuthLayout = () => {
    const { t } = useTranslation();
    const location = useLocation();
    const outlet = useOutlet();
    const perks = t('pub.auth.perks', { returnObjects: true });
    const wide = location.pathname === '/register-center';
    const seoKey = { '/login': 'login', '/register-center': 'register', '/forgot-password': 'forgot' }[location.pathname] || 'forgot';
    usePageMeta({
        title: t(`pub.seo.${seoKey}.title`),
        description: t(`pub.seo.${seoKey}.description`),
        path: location.pathname,
        noindex: location.pathname === '/reset-password',
    });
    const desktop = useMediaQuery('(min-width: 1024px)');

    return (
        <MascotProvider>
            <PublicRoot className="auth">
                <aside className="auth-brand">
                    <div className="auth-brand__sky" aria-hidden="true" />
                    <div className="auth-brand__grid" aria-hidden="true" />

                    <div className="auth-brand__body">
                        <Link to="/" className="auth-brand__logo" aria-label="EduComfort — home">
                            <SiteLogo size={60} onDark animate />
                        </Link>
                        <div className="auth-brand__copy">
                            <h2>{t('pub.auth.brandTitle')}</h2>
                            <p>{t('pub.auth.brandSub')}</p>
                        </div>
                        <div className="auth-brand__stage">
                            {desktop && <EduMascot />}
                        </div>
                        <ul className="auth-brand__perks">
                            {perks.map((p, i) => {
                                const Icon = PERK_ICONS[i];
                                return (
                                    <li key={p}>
                                        <span className="auth-brand__perk-icon" aria-hidden="true"><Icon size={16} strokeWidth={1.9} /></span>
                                        {p}
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </aside>

                <div className="auth-main">
                    <div className="auth-main__glow" aria-hidden="true" />
                    <div className="auth-topbar">
                        {desktop ? (
                            <Link to="/" className="auth-back">
                                <ArrowLeft size={18} strokeWidth={1.75} aria-hidden="true" />
                                {t('pub.common.backHome')}
                            </Link>
                        ) : (
                            <div className="auth-topbar__start">
                                <Link to="/" className="auth-back auth-back--icon" aria-label={t('pub.common.backHome')}>
                                    <ArrowLeft size={20} strokeWidth={1.9} aria-hidden="true" />
                                </Link>
                                <Link to="/" className="auth-topbar__logo" aria-label="EduComfort — home">
                                    <SiteLogo size={42} />
                                </Link>
                            </div>
                        )}
                        <div className="auth-topbar__actions">
                            <LanguageMenu />
                            <ThemeToggle />
                        </div>
                    </div>

                    <main className={`auth-content${wide ? ' is-wide' : ''}`} id="main">
                        <div className="auth-content__inner">
                            {!desktop && <div className="auth-mascot"><EduMascot compact /></div>}
                            <div className="auth-card">
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.div
                                        key={location.pathname}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: -8 }}
                                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                                    >
                                        <Suspense fallback={<div className="auth-loading" aria-label={t('pub.auth.pageTransition')} />}>
                                            {outlet}
                                        </Suspense>
                                    </motion.div>
                                </AnimatePresence>
                            </div>
                        </div>
                    </main>
                </div>
            </PublicRoot>
        </MascotProvider>
    );
};

export default AuthLayout;
