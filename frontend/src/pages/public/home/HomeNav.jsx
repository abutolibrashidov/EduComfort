import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import {
    ArrowRight, BookOpenCheck, Building2, ChevronDown, CircleHelp, FileText, GraduationCap,
    HeartHandshake, LayoutDashboard, Mail, Menu, School, Scale, Sparkles, UsersRound, Workflow, X,
} from 'lucide-react';
import LanguageMenu from '../../../components/public/LanguageMenu';
import InstallApp from '../../../components/InstallApp';
import { SectionLink, SiteLogo } from '../../../components/public/PublicRoot';
import { SUPPORT_EMAIL, SUPPORT_TELEGRAM, SUPPORT_TELEGRAM_URL } from '../../../components/public/Footer';
import { TelegramIcon } from '../../../components/public/BrandIcons';
import { cx, useFocusTrap, useScrolled } from '../../../components/public/hooks';
import { EASE } from '../../../components/public/Reveal';

const PANEL_ICONS = [LayoutDashboard, UsersRound, GraduationCap, HeartHandshake];
const MENU_MOTION = {
    initial: { opacity: 0, y: -6, scale: 0.98 },
    animate: { opacity: 1, y: 0, scale: 1 },
    exit: { opacity: 0, y: -6, scale: 0.98 },
    transition: { duration: 0.18, ease: EASE },
};

/* One top-level item with a dropdown. Opens on hover (pointer devices) and on click/Enter; Escape closes. */
const MenuItem = ({ id, label, open, setOpen, children }) => {
    const timer = useRef(null);
    const isOpen = open === id;
    const show = () => { clearTimeout(timer.current); setOpen(id); };
    const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen((o) => (o === id ? null : o)), 120); };
    useEffect(() => () => clearTimeout(timer.current), []);

    return (
        <li
            className="hm-menu__item"
            onPointerEnter={(e) => e.pointerType === 'mouse' && show()}
            onPointerLeave={(e) => e.pointerType === 'mouse' && hide()}
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen((o) => (o === id ? null : o)); }}
            onKeyDown={(e) => { if (e.key === 'Escape' && isOpen) { setOpen(null); e.currentTarget.querySelector('button')?.focus(); } }}
        >
            <button type="button" className="hm-menu__trigger" aria-expanded={isOpen} aria-controls={`hm-menu-${id}`}
                onClick={() => setOpen(isOpen ? null : id)}>
                {label}
                <ChevronDown size={15} strokeWidth={2.2} aria-hidden="true" />
            </button>
            <AnimatePresence>
                {isOpen && (
                    <motion.div id={`hm-menu-${id}`} {...MENU_MOTION}>
                        {children(() => setOpen(null))}
                    </motion.div>
                )}
            </AnimatePresence>
        </li>
    );
};

const MegaLink = ({ section, to, href, icon: Icon, title, body, row, onNavigate }) => {
    const inner = (
        <>
            <span className="hm-mega__icon"><Icon size={row ? 16 : 18} strokeWidth={2} aria-hidden="true" /></span>
            <span>
                <strong>{title}</strong>
                {body && <span>{body}</span>}
            </span>
        </>
    );
    const className = cx('hm-mega__link', row && 'hm-mega__link--row');
    if (section) return <SectionLink id={section} className={className} onNavigate={onNavigate}>{inner}</SectionLink>;
    if (to) return <Link to={to} className={className} onClick={onNavigate}>{inner}</Link>;
    const external = href?.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {};
    return <a href={href} className={className} onClick={onNavigate} {...external}>{inner}</a>;
};

const HomeNav = () => {
    const { t } = useTranslation();
    const list = (key) => t(key, { returnObjects: true });
    const scrolled = useScrolled(8);
    const [open, setOpen] = useState(null);
    const [sheet, setSheet] = useState(false);
    const sheetRef = useRef(null);
    const navRef = useRef(null);
    const closeSheet = useCallback(() => setSheet(false), []);
    useFocusTrap(sheetRef, sheet, closeSheet);

    // Close an open dropdown when clicking anywhere outside the bar (touch devices have no hover-out).
    useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => { if (!navRef.current?.contains(e.target)) setOpen(null); };
        document.addEventListener('pointerdown', onDown);
        return () => document.removeEventListener('pointerdown', onDown);
    }, [open]);

    useEffect(() => {
        if (!sheet) return undefined;
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = prev; };
    }, [sheet]);

    const panels = list('pub.home.nav.panels');
    const solutions = list('pub.home.nav.solutionItems');
    const resources = [
        { section: 'how', icon: Workflow, title: t('pub.home.nav.how') },
        { section: 'faq', icon: CircleHelp, title: t('pub.home.nav.faq') },
        { to: '/privacy-policy', icon: FileText, title: t('pub.home.footer.privacy') },
        { to: '/terms-of-service', icon: Scale, title: t('pub.home.footer.terms') },
        { href: `mailto:${SUPPORT_EMAIL}`, icon: Mail, title: t('pub.home.nav.contact'), body: SUPPORT_EMAIL },
        { href: SUPPORT_TELEGRAM_URL, icon: TelegramIcon, title: 'Telegram', body: SUPPORT_TELEGRAM },
    ];

    return (
        <header ref={navRef} className={cx('hm-navbar', scrolled && 'is-scrolled', open && 'is-open')}>
            <div className="hm-wrap">
                <div className="hm-navbar__bar">
                    <Link to="/" className="hm-brand" aria-label={t('pub.home.nav.home')}>
                        <SiteLogo size={52} onDark animate />
                    </Link>

                    <nav aria-label={t('pub.home.nav.label')}>
                        <ul className="hm-menu">
                            <MenuItem id="product" label={t('pub.home.nav.product')} open={open} setOpen={setOpen}>
                                {(close) => (
                                    <div className="hm-mega hm-mega--product">
                                        {panels.map((p, i) => (
                                            <MegaLink key={p.title} section="panels" icon={PANEL_ICONS[i]} title={p.title} body={p.body} onNavigate={close} />
                                        ))}
                                        <SectionLink id="ai" className="hm-mega__feature" onNavigate={close}>
                                            <span>
                                                <small>{t('pub.home.nav.featured.eyebrow')}</small>
                                                <strong>{t('pub.home.nav.featured.title')}</strong>
                                                <p>{t('pub.home.nav.featured.body')}</p>
                                            </span>
                                            <span className="hm-link">{t('pub.home.nav.featured.cta')} <ArrowRight size={15} aria-hidden="true" /></span>
                                        </SectionLink>
                                        <div className="hm-mega__foot">
                                            <span>{t('pub.home.nav.allFeatures')}</span>
                                            <SectionLink id="features" className="hm-link" onNavigate={close}>
                                                {t('pub.home.nav.features')} <ArrowRight size={15} aria-hidden="true" />
                                            </SectionLink>
                                        </div>
                                    </div>
                                )}
                            </MenuItem>
                            <MenuItem id="solutions" label={t('pub.home.nav.solutions')} open={open} setOpen={setOpen}>
                                {(close) => (
                                    <div className="hm-mega hm-mega--solutions">
                                        {solutions.map((s, i) => (
                                            <MegaLink key={s.title} section="solutions" icon={i === 0 ? Building2 : School} title={s.title} body={s.body} onNavigate={close} />
                                        ))}
                                    </div>
                                )}
                            </MenuItem>
                            <li><SectionLink id="pricing" className="hm-menu__trigger">{t('pub.home.nav.pricing')}</SectionLink></li>
                            <MenuItem id="resources" label={t('pub.home.nav.resources')} open={open} setOpen={setOpen}>
                                {(close) => (
                                    <div className="hm-mega hm-mega--resources">
                                        {resources.map((r) => <MegaLink key={r.title} row {...r} onNavigate={close} />)}
                                    </div>
                                )}
                            </MenuItem>
                        </ul>
                    </nav>

                    <div className="hm-navbar__end">
                        <InstallApp className="hm-navbar__install" iconOnly />
                        <LanguageMenu />
                        <Link to="/login" className="hm-navbar__login">{t('pub.home.nav.login')}</Link>
                        <Link to="/register-center?type=CENTER" className="hm-btn hm-btn--primary hm-btn--sm">{t('pub.home.nav.cta')}</Link>
                        <button type="button" className="hm-burger" aria-label={t('pub.common.openMenu')} aria-expanded={sheet}
                            onClick={() => setSheet(true)}>
                            <Menu size={20} aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </div>

            {/* Rendered outside the sticky header: its z-index would otherwise trap the sheet under page content */}
            {createPortal(<AnimatePresence>
                {sheet && (
                    <motion.div ref={sheetRef} className="hm-sheet" role="dialog" aria-modal="true" aria-label={t('pub.home.nav.label')}
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                        <div className="hm-sheet__top">
                            <SiteLogo size={40} onDark />
                            <button type="button" className="hm-burger" aria-label={t('pub.common.closeMenu')} onClick={closeSheet}>
                                <X size={20} aria-hidden="true" />
                            </button>
                        </div>
                        <div className="hm-sheet__group">
                            <h2>{t('pub.home.nav.product')}</h2>
                            <SectionLink id="features" onNavigate={closeSheet}><Sparkles size={18} aria-hidden="true" />{t('pub.home.nav.features')}</SectionLink>
                            <SectionLink id="panels" onNavigate={closeSheet}><LayoutDashboard size={18} aria-hidden="true" />{t('pub.home.nav.panelsLink')}</SectionLink>
                            <SectionLink id="ai" onNavigate={closeSheet}><BookOpenCheck size={18} aria-hidden="true" />{t('pub.home.nav.featured.eyebrow')}</SectionLink>
                            <SectionLink id="pricing" onNavigate={closeSheet}><FileText size={18} aria-hidden="true" />{t('pub.home.nav.pricing')}</SectionLink>
                        </div>
                        <div className="hm-sheet__group">
                            <h2>{t('pub.home.nav.solutions')}</h2>
                            {solutions.map((s, i) => {
                                const Icon = i === 0 ? Building2 : School;
                                return <SectionLink key={s.title} id="solutions" onNavigate={closeSheet}><Icon size={18} aria-hidden="true" />{s.title}</SectionLink>;
                            })}
                        </div>
                        <div className="hm-sheet__group">
                            <h2>{t('pub.home.nav.resources')}</h2>
                            <SectionLink id="how" onNavigate={closeSheet}><Workflow size={18} aria-hidden="true" />{t('pub.home.nav.how')}</SectionLink>
                            <SectionLink id="faq" onNavigate={closeSheet}><CircleHelp size={18} aria-hidden="true" />{t('pub.home.nav.faq')}</SectionLink>
                            <a href={`mailto:${SUPPORT_EMAIL}`}><Mail size={18} aria-hidden="true" />{t('pub.home.nav.contact')}</a>
                            <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer"><TelegramIcon size={18} />Telegram {SUPPORT_TELEGRAM}</a>
                        </div>
                        <div className="hm-sheet__actions">
                            <Link to="/register-center?type=CENTER" className="hm-btn hm-btn--primary hm-btn--lg" onClick={closeSheet}>{t('pub.home.nav.cta')}</Link>
                            <Link to="/login" className="hm-btn hm-btn--ghost hm-btn--lg" onClick={closeSheet}>{t('pub.home.nav.login')}</Link>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>, navRef.current?.closest('.hm') || document.body)}
        </header>
    );
};

export default HomeNav;
