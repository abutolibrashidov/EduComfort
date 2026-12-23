import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Dropdown, Modal, Popover, Spin } from 'antd';
import { motion } from 'framer-motion';
import { ArrowLeft, Bell, Check, ChevronsLeft, ChevronsRight, Eye, Globe, LogOut, Menu, MessageSquareText, Moon, Palette, Sun, UserRound, X } from 'lucide-react';
import { impersonatingAdmin, stopImpersonation } from '../../api/session';
import { LANGUAGES, findLanguage } from '../../i18n';
import Logo from '../Logo';
import FeedbackWidget from '../FeedbackWidget';
import AiLauncher from '../ai/AiLauncher';
import { ACCENT_IDS, ACCENTS, THEME_IDS, THEMES, accentVars, usePanelAppearance } from './appearance';
import useResponsiveTables from './useResponsiveTables';
import InstallApp from '../InstallApp';
import { usePageMeta } from '../../seo';
import '../../styles/panel.css';
import '../../styles/panel-themes.css';

const COLLAPSE_KEY = 'pn_sidebar_collapsed';

const readCollapsed = () => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; }
};

// The nav item whose path is the longest prefix of the current URL is the active one.
const findActive = (sections, pathname) => {
    let best = null;
    sections.forEach((s) => s.items.forEach((item) => {
        const hit = pathname === item.key || pathname.startsWith(`${item.key}/`);
        if (hit && (!best || item.key.length > best.key.length)) best = item;
    }));
    return best;
};

const initialsOf = (user) => {
    const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.name || user?.email || '';
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'E';
};

/*
 * Shared frame for every signed-in panel (admin, teacher, student, staff, parent, platform).
 * Dark navy sidebar with grouped navigation, a light work area and a slim sticky top bar —
 * the same palette and type as the public site.
 *
 * sections: [{ title?, items: [{ key, icon: LucideIcon, label, badge? }] }]
 * ai: { fullPath?, kind? } shows Edu, the floating AI (kind 'tutor' for students, 'assistant' for teachers;
 *     fullPath = the role's full AI page)
 * tabs: [{ key, label? }] the main destinations for the phone tab bar; its last button ("Menu") opens the sidebar
 *     with everything else
 * variant: an alternative skin on top of the shared frame, e.g. 'owner' (styles/owner.css)
 */
export default function PanelShell({
    sections, brand, roleLabel, user, unread = 0, messagesPath, profilePath,
    onLogout, actions, tabs, fallbackTitle, ai, variant,
}) {
    const { t, i18n } = useTranslation();
    const location = useLocation();
    const navigate = useNavigate();
    const [collapsed, setCollapsed] = useState(readCollapsed);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [confirmLogout, setConfirmLogout] = useState(false);
    const [feedbackOpen, setFeedbackOpen] = useState(false);
    const { mode, accent, theme, gradient, gradientInk, colors, isDark, setMode, setAccent, setTheme } = usePanelAppearance();
    const themed = theme !== 'classic';
    // Tables become cards on phones (styles/responsive.css)
    useResponsiveTables();

    // Mode + accent also go on <html>, so antd popups rendered outside the panel (modals, dropdowns) match it
    useEffect(() => {
        const root = document.documentElement;
        const vars = accentVars(colors, isDark);
        if (gradient) { vars['--pn-grad'] = gradient; vars['--pn-grad-ink'] = gradientInk; }
        root.dataset.pnMode = mode;
        if (themed) root.dataset.pnTheme = theme;
        Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));
        return () => {
            delete root.dataset.pnMode;
            delete root.dataset.pnTheme;
            Object.keys(vars).forEach((k) => root.style.removeProperty(k));
        };
    }, [mode, colors, isDark, gradient, gradientInk, theme, themed]);
    // Every sign-out button asks first, so a stray click never ends the session
    const askLogout = () => setConfirmLogout(true);

    useEffect(() => { setMobileOpen(false); }, [location.pathname]);
    useEffect(() => {
        try { localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0'); } catch { /* ignore */ }
    }, [collapsed]);

    const active = findActive(sections, location.pathname);
    // Signed-in panels are private: tab title only, never indexed
    usePageMeta({ title: `${active?.label || fallbackTitle || roleLabel} — EduComfort`, noindex: true });
    const userName = [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.name || roleLabel;
    const lang = findLanguage(i18n.language);

    // An admin viewing this panel as one of their users (see Users → "open dashboard")
    const viewingAs = !!impersonatingAdmin();
    // Full-height views (chat, AI tutor) subtract the real height of the "viewing as" bar,
    // whatever it wraps to on a phone, so they still fit the screen exactly
    const shellRef = useRef(null);
    const viewAsRef = useRef(null);
    useEffect(() => {
        const bar = viewAsRef.current;
        const shell = shellRef.current;
        if (!bar || !shell || typeof ResizeObserver === 'undefined') return undefined;
        const sync = () => shell.style.setProperty('--pn-viewas-h', `${Math.ceil(bar.getBoundingClientRect().height)}px`);
        sync();
        const ro = new ResizeObserver(sync);
        ro.observe(bar);
        return () => { ro.disconnect(); shell.style.removeProperty('--pn-viewas-h'); };
    }, [viewingAs]);
    const backToAdmin = () => {
        stopImpersonation();
        window.location.assign('/admin/users');
    };

    const changeLanguage = (code) => {
        i18n.changeLanguage(code);
        try { localStorage.setItem('language', code); } catch { /* ignore */ }
    };

    const sidebar = (
        <aside className={`pn-side${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-open' : ''}`} aria-label={t('pub.panel.navigation', 'Navigation')}>
            <div className="pn-side__brand">
                <Link to={sections[0]?.items[0]?.key || '/'} className="pn-side__logo" title={brand?.name}>
                    {brand?.logoUrl
                        ? <img src={brand.logoUrl} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                        : <Logo size={40} onDark />}
                    <span className="pn-side__name">
                        <strong>{brand?.name || 'EduComfort'}</strong>
                        <small>{roleLabel}</small>
                    </span>
                </Link>
                <button type="button" className="pn-side__close" onClick={() => setMobileOpen(false)} aria-label={t('pub.panel.closeMenu', 'Close menu')}>
                    <X size={18} />
                </button>
            </div>

            <div className="pn-side__langs" role="group" aria-label={t('pub.common.language', 'Language')}>
                {LANGUAGES.map((l) => (
                    <button key={l.code} type="button" className={`pn-side__lang${lang.code === l.code ? ' is-active' : ''}`}
                        aria-pressed={lang.code === l.code} title={l.label} onClick={() => changeLanguage(l.code)}>
                        {l.short}
                    </button>
                ))}
            </div>

            <nav className="pn-nav">
                {sections.map((section, i) => (
                    <div className="pn-nav__group" key={section.title || i}>
                        {section.title && <div className="pn-nav__title">{section.title}</div>}
                        {section.items.map((item) => {
                            const Icon = item.icon;
                            const isActive = active?.key === item.key;
                            return (
                                <Link key={item.key} to={item.key} className={`pn-nav__item${isActive ? ' is-active' : ''}`}
                                    aria-current={isActive ? 'page' : undefined} title={collapsed ? item.label : undefined}>
                                    <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                                    <span className="pn-nav__label">{item.label}</span>
                                    {item.badge > 0 && <span className="pn-nav__badge">{item.badge > 99 ? '99+' : item.badge}</span>}
                                </Link>
                            );
                        })}
                    </div>
                ))}
            </nav>

            <div className="pn-side__foot">
                <button type="button" className="pn-side__user" onClick={() => profilePath && navigate(profilePath)} title={userName}>
                    <span className="pn-avatar">{user?.avatarUrl ? <img src={user.avatarUrl} alt="" /> : initialsOf(user)}</span>
                    <span className="pn-side__who"><strong>{userName}</strong><small>{roleLabel}</small></span>
                </button>
                <button type="button" className="pn-icon-btn pn-icon-btn--dark" onClick={askLogout} title={t('logout', 'Logout')} aria-label={t('logout', 'Logout')}>
                    <LogOut size={17} />
                </button>
            </div>

            <button type="button" className="pn-side__collapse" onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? t('pub.panel.expand', 'Expand menu') : t('pub.panel.collapse', 'Collapse menu')}>
                {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
            </button>
        </aside>
    );

    return (
        <div ref={shellRef} className={`pn${variant ? ` pn--${variant}` : ''}${themed ? ` pn--themed pn--theme-${theme}` : ''}${collapsed ? ' pn--collapsed' : ''}${tabs?.length ? ' pn--has-bottom' : ''}`}
            data-mode={mode} style={{ ...accentVars(colors, isDark), ...(gradient ? { '--pn-grad': gradient, '--pn-grad-ink': gradientInk } : {}) }}>
            {sidebar}
            {mobileOpen && <div className="pn-scrim" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

            <div className="pn-main">
                <header className="pn-top">
                    <div className="pn-top__left">
                        <button type="button" className="pn-icon-btn pn-top__burger" onClick={() => setMobileOpen(true)} aria-label={t('pub.common.openMenu', 'Open menu')}>
                            <Menu size={20} />
                        </button>
                        <div className="pn-top__title">
                            <h1>{active?.label || fallbackTitle}</h1>
                            {brand?.institution && <span>{brand.institution}</span>}
                        </div>
                    </div>
                    <div className="pn-top__right">
                        {actions}
                        <InstallApp className="pn-icon-btn pn-install" iconOnly />
                        <Popover trigger="click" placement="bottomRight" arrow={false} overlayClassName="pn-look-pop"
                            content={(
                                <div className="pn-look">
                                    <p className="pn-look__title">{t('pub.panel.look.mode')}</p>
                                    <div className="pn-look__modes" role="radiogroup" aria-label={t('pub.panel.look.mode')}>
                                        {[['light', Sun], ['dark', Moon]].map(([m, Icon]) => (
                                            <button key={m} type="button" role="radio" aria-checked={mode === m}
                                                className={`pn-look__mode${mode === m ? ' is-active' : ''}`} onClick={() => setMode(m)}>
                                                <Icon size={16} aria-hidden="true" />{t(`pub.panel.look.${m}`)}
                                            </button>
                                        ))}
                                    </div>
                                    <p className="pn-look__title">{t('pub.panel.look.color')}</p>
                                    <div className="pn-look__swatches" role="radiogroup" aria-label={t('pub.panel.look.color')}>
                                        {ACCENT_IDS.map((id) => {
                                            const on = !themed && accent === id;
                                            return (
                                                <button key={id} type="button" role="radio" aria-checked={on}
                                                    className={`pn-look__swatch${on ? ' is-active' : ''}`}
                                                    style={{ '--sw': ACCENTS[id].main }} onClick={() => { setTheme('classic'); setAccent(id); }}
                                                    title={t(`pub.panel.look.colors.${id}`)} aria-label={t(`pub.panel.look.colors.${id}`)}>
                                                    {on && <Check size={15} strokeWidth={3} aria-hidden="true" />}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    <p className="pn-look__title pn-look__title--gap">{t('pub.panel.look.gradient')}</p>
                                    <div className="pn-look__swatches" role="radiogroup" aria-label={t('pub.panel.look.gradient')}>
                                        {THEME_IDS.filter((id) => THEMES[id]).map((id) => (
                                            <button key={id} type="button" role="radio" aria-checked={theme === id}
                                                className={`pn-look__swatch pn-look__swatch--grad${theme === id ? ' is-active' : ''}`}
                                                style={{ '--sw': THEMES[id].colors.main, '--swg': THEMES[id].swatch }} onClick={() => setTheme(id)}
                                                title={t(`pub.panel.look.themes.${id}`)} aria-label={t(`pub.panel.look.themes.${id}`)}>
                                                {theme === id && <Check size={15} strokeWidth={3} aria-hidden="true" />}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}>
                            <button type="button" className="pn-icon-btn" aria-label={t('pub.panel.look.title')} title={t('pub.panel.look.title')}>
                                <Palette size={18} />
                            </button>
                        </Popover>
                        <Dropdown trigger={['click']} placement="bottomRight"
                            menu={{ items: LANGUAGES.map((l) => ({ key: l.code, label: l.label })), selectedKeys: [lang.code], onClick: ({ key }) => changeLanguage(key) }}>
                            <button type="button" className="pn-chip" aria-label={lang.label}>
                                <Globe size={16} aria-hidden="true" /><span>{lang.short}</span>
                            </button>
                        </Dropdown>
                        {messagesPath && (
                            <button type="button" className="pn-icon-btn" onClick={() => navigate(messagesPath)} aria-label={t('messages', 'Messages')}>
                                <Bell size={19} />
                                {unread > 0 && <span className="pn-dot">{unread > 9 ? '9+' : unread}</span>}
                            </button>
                        )}
                        <Dropdown trigger={['click']} placement="bottomRight"
                            menu={{
                                items: [
                                    ...(profilePath ? [{ key: 'profile', label: t('profile', 'Profile'), icon: <UserRound size={15} /> }] : []),
                                    { key: 'feedback', label: t('feedback.leave_feedback', 'Leave feedback'), icon: <MessageSquareText size={15} /> },
                                    { type: 'divider' },
                                    { key: 'logout', label: t('logout', 'Logout'), icon: <LogOut size={15} />, danger: true },
                                ],
                                onClick: ({ key }) => {
                                    if (key === 'logout') askLogout();
                                    else if (key === 'feedback') setFeedbackOpen(true);
                                    else navigate(profilePath);
                                },
                            }}>
                            <button type="button" className="pn-me" aria-label={userName}>
                                <span className="pn-avatar pn-avatar--sm">{user?.avatarUrl ? <img src={user.avatarUrl} alt="" /> : initialsOf(user)}</span>
                                <span className="pn-me__text"><strong>{userName}</strong><small>{roleLabel}</small></span>
                            </button>
                        </Dropdown>
                    </div>
                </header>

                {viewingAs && (
                    <div className="pn-viewas" role="status" ref={viewAsRef}>
                        <Eye size={16} aria-hidden="true" />
                        <span className="pn-viewas__text">{t('pub.panel.viewingAs', { name: userName })}</span>
                        <button type="button" className="pn-viewas__back" onClick={backToAdmin} aria-label={t('pub.panel.backToAdmin')} title={t('pub.panel.backToAdmin')}>
                            <ArrowLeft size={15} aria-hidden="true" />
                            {/* phones get the short "Ortga" so the bar stays one line */}
                            <span className="pn-viewas__full">{t('pub.panel.backToAdmin')}</span>
                            <span className="pn-viewas__short" aria-hidden="true">{t('pub.chat.back')}</span>
                        </button>
                    </div>
                )}

                <main className="pn-content" id="main">
                    <Suspense fallback={<div className="pn-loading"><Spin size="large" /></div>}>
                        <motion.div key={location.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                            <Outlet />
                        </motion.div>
                    </Suspense>
                </main>
            </div>

            {tabs?.length > 0 && (
                <div className="pn-bottom">
                    <nav className="pn-tabbar" aria-label={t('pub.panel.navigation', 'Navigation')}>
                        {tabs.map(({ key, label }) => {
                            const item = sections.flatMap((s) => s.items).find((i) => i.key === key);
                            if (!item) return null;
                            const Icon = item.icon;
                            const isActive = active?.key === key;
                            return (
                                <Link key={key} to={key} className={`pn-tabbar__item${isActive ? ' is-active' : ''}`} aria-current={isActive ? 'page' : undefined}>
                                    {isActive && <motion.span layoutId="pnTabIndicator" className="pn-tabbar__indicator" transition={{ type: 'spring', stiffness: 300, damping: 30 }} />}
                                    <span className="pn-tabbar__icon" aria-hidden="true">
                                        <Icon size={20} strokeWidth={1.9} />
                                        {item.badge > 0 && <span className="pn-tabbar__badge">{item.badge > 9 ? '9+' : item.badge}</span>}
                                    </span>
                                    <span className="pn-tabbar__label">{label || item.label}</span>
                                </Link>
                            );
                        })}
                        {/* Everything else lives in the sidebar */}
                        <button type="button" className={`pn-tabbar__item${active && !tabs.some((x) => x.key === active.key) ? ' is-active' : ''}`}
                            onClick={() => setMobileOpen(true)} aria-label={t('pub.panel.menu')} aria-expanded={mobileOpen}>
                            <span className="pn-tabbar__icon" aria-hidden="true"><Menu size={20} strokeWidth={1.9} /></span>
                            <span className="pn-tabbar__label">{t('pub.panel.menu')}</span>
                        </button>
                    </nav>
                </div>
            )}
            <FeedbackWidget open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
            {ai && <AiLauncher fullPath={ai.fullPath} kind={ai.kind} />}

            <Modal
                open={confirmLogout}
                centered
                width={400}
                className="pn-logout"
                title={<span className="pn-logout__title"><span className="pn-logout__icon"><LogOut size={18} /></span>{t('pub.panel.logoutTitle')}</span>}
                okText={t('pub.panel.logoutOk')}
                cancelText={t('pub.panel.logoutCancel')}
                okButtonProps={{ danger: true }}
                onOk={() => { setConfirmLogout(false); onLogout(); }}
                onCancel={() => setConfirmLogout(false)}
            >
                <p className="pn-logout__text">{t('pub.panel.logoutText')}</p>
            </Modal>
        </div>
    );
}
