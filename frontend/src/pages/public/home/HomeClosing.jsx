import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Mail } from 'lucide-react';
import { SectionLink, SiteLogo } from '../../../components/public/PublicRoot';
import { INSTAGRAM, INSTAGRAM_URL, SUPPORT_EMAIL, SUPPORT_PHONE, SUPPORT_PHONE_URL, SUPPORT_TELEGRAM, SUPPORT_TELEGRAM_URL } from '../../../components/public/Footer';
import { InstagramAppIcon, MailAppIcon, PhoneAppIcon, TelegramAppIcon, TelegramIcon } from '../../../components/public/BrandIcons';
import Reveal, { EASE } from '../../../components/public/Reveal';

/* ---------------- FAQ ---------------- */
export const Faq = () => {
    const { t } = useTranslation();
    const items = t('pub.home.faq.items', { returnObjects: true });
    const [open, setOpen] = useState(0);
    const uid = useId();

    return (
        <section id="faq" className="hm-section" aria-labelledby="hm-faq-title">
            <div className="hm-wrap hm-faq">
                <Reveal className="hm-faq__aside">
                    <span className="hm-eyebrow">{t('pub.home.faq.eyebrow')}</span>
                    <h2 className="hm-h2" id="hm-faq-title">{t('pub.home.faq.title')}</h2>
                    <div className="hm-faq__contact">
                        <strong>{t('pub.home.faq.contactTitle')}</strong>
                        <p>{t('pub.home.faq.contactBody')}</p>
                        <a href={`mailto:${SUPPORT_EMAIL}`} className="hm-btn hm-btn--ghost hm-btn--sm"><Mail size={15} aria-hidden="true" />{SUPPORT_EMAIL}</a>
                        <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="hm-btn hm-btn--ghost hm-btn--sm"><TelegramIcon size={15} />{SUPPORT_TELEGRAM}</a>
                    </div>
                </Reveal>
                <Reveal delay={0.08} className="hm-acc">
                    {items.map((item, i) => {
                        const isOpen = open === i;
                        return (
                            <div key={item.q} className="hm-acc__item">
                                <h3>
                                    <button type="button" id={`${uid}-q${i}`} className="hm-acc__q" aria-expanded={isOpen}
                                        aria-controls={`${uid}-a${i}`} onClick={() => setOpen(isOpen ? -1 : i)}>
                                        {item.q}
                                        <span className="hm-acc__sign" aria-hidden="true" />
                                    </button>
                                </h3>
                                <AnimatePresence initial={false}>
                                    {isOpen && (
                                        <motion.div id={`${uid}-a${i}`} role="region" aria-labelledby={`${uid}-q${i}`} className="hm-acc__a"
                                            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                                            transition={{ duration: 0.3, ease: EASE }}>
                                            <p>{item.a}</p>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        );
                    })}
                </Reveal>
            </div>
        </section>
    );
};

/* ---------------- Final CTA ---------------- */
export const FinalCta = () => {
    const { t } = useTranslation();
    return (
        <section className="hm-wrap" aria-labelledby="hm-cta-title">
            <Reveal className="hm-cta">
                <div>
                    <h2 id="hm-cta-title">{t('pub.home.cta.title')}</h2>
                    <p>{t('pub.home.cta.sub')}</p>
                    <div className="hm-actions">
                        <Link to="/register-center?type=CENTER" className="hm-btn hm-btn--light hm-btn--lg">
                            {t('pub.home.cta.center')} <ArrowRight size={18} aria-hidden="true" />
                        </Link>
                        <Link to="/register-center?type=SCHOOL" className="hm-btn hm-btn--ghost hm-btn--lg">{t('pub.home.cta.school')}</Link>
                    </div>
                    <div className="hm-cta__micro">
                        <span>{t('pub.home.cta.micro')}</span>
                        <a href={`mailto:${SUPPORT_EMAIL}`} className="hm-cta__contact"><Mail size={15} aria-hidden="true" />{SUPPORT_EMAIL}</a>
                        <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="hm-cta__contact hm-cta__contact--tg"><TelegramIcon size={15} />{SUPPORT_TELEGRAM}</a>
                    </div>
                </div>
                {/* What staff receive from the admin: a login card. Decorative. */}
                <div className="hm-cta__stack" aria-hidden="true">
                    <div className="hm-card hm-card--back">
                        <small>{t('pub.home.cta.card2Eyebrow')}</small>
                        <strong>{t('pub.home.cta.card2Title')}</strong>
                        <div className="hm-field">{t('pub.home.cta.card2Field1')}<em>{t('pub.home.cta.card2Value1')}</em></div>
                        <div className="hm-field">{t('pub.home.cta.card2Field2')}<em>{t('pub.home.cta.card2Value2')}</em></div>
                    </div>
                    <div className="hm-card hm-card--front">
                        <small>EduComfort</small>
                        <strong>{t('pub.home.cta.cardTitle')}</strong>
                        <div className="hm-field">{t('pub.home.cta.cardLogin')}<em>90 123 45 67</em></div>
                        <div className="hm-field">{t('pub.home.cta.cardPassword')}<em>••••••••</em></div>
                        <div className="hm-card__btn">{t('pub.home.cta.cardButton')}</div>
                    </div>
                </div>
            </Reveal>
        </section>
    );
};

/* ---------------- Footer ---------------- */
export const HomeFooter = () => {
    const { t } = useTranslation();
    const year = new Date().getFullYear();
    const columns = [
        {
            title: t('pub.home.nav.product'),
            links: [
                { section: 'features', label: t('pub.home.nav.features') },
                { section: 'panels', label: t('pub.home.nav.panelsLink') },
                { section: 'ai', label: t('pub.home.nav.featured.eyebrow') },
                { section: 'pricing', label: t('pub.home.nav.pricing') },
            ],
        },
        {
            title: t('pub.home.nav.solutions'),
            links: [
                { to: '/register-center?type=CENTER', label: t('pub.home.footer.centers') },
                { to: '/register-center?type=SCHOOL', label: t('pub.home.footer.schools') },
                { section: 'how', label: t('pub.home.nav.how') },
            ],
        },
        {
            title: t('pub.home.nav.resources'),
            links: [
                { section: 'faq', label: t('pub.home.nav.faq') },
                { to: '/login', label: t('pub.home.nav.login') },
                { to: '/forgot-password', label: t('pub.home.footer.forgot') },
                { href: `mailto:${SUPPORT_EMAIL}`, label: t('pub.home.nav.contact') },
                { href: SUPPORT_TELEGRAM_URL, label: 'Telegram', external: true },
                { href: INSTAGRAM_URL, label: 'Instagram', external: true },
            ],
        },
        {
            title: t('pub.home.footer.legal'),
            links: [
                { to: '/privacy-policy', label: t('pub.home.footer.privacy') },
                { to: '/terms-of-service', label: t('pub.home.footer.terms') },
                { to: '/privacy-policy#section-4', label: t('pub.footer.cookies') },
            ],
        },
    ];

    return (
        <footer className="hm-footer">
            <div className="hm-wrap">
                <div className="hm-footer__grid">
                    <div className="hm-footer__brand">
                        <Link to="/" aria-label={t('pub.home.nav.home')}><SiteLogo size={40} onDark /></Link>
                        <div className="hm-footer__apps">
                            <a href={SUPPORT_PHONE_URL} className="hm-footer__app"><PhoneAppIcon size={26} />{SUPPORT_PHONE}</a>
                            <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="hm-footer__app"><TelegramAppIcon size={26} />{SUPPORT_TELEGRAM}</a>
                            <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="hm-footer__app"><InstagramAppIcon size={26} />{INSTAGRAM}</a>
                            <a href={`mailto:${SUPPORT_EMAIL}`} className="hm-footer__app"><MailAppIcon size={26} />{SUPPORT_EMAIL}</a>
                        </div>
                    </div>
                    {columns.map((col) => (
                        <nav key={col.title} className="hm-footer__col" aria-label={col.title}>
                            <h2>{col.title}</h2>
                            <ul>
                                {col.links.map((l) => (
                                    <li key={l.label}>
                                        {l.section && <SectionLink id={l.section}>{l.label}</SectionLink>}
                                        {l.to && <Link to={l.to}>{l.label}</Link>}
                                        {l.href && <a href={l.href} {...(l.external && { target: '_blank', rel: 'noopener noreferrer' })}>{l.label}</a>}
                                    </li>
                                ))}
                            </ul>
                        </nav>
                    ))}
                </div>
                <div className="hm-footer__bottom">
                    <span>© {year} EduComfort. {t('pub.home.footer.rights')}</span>
                </div>
            </div>
            <span className="hm-footer__wordmark" aria-hidden="true">EduComfort</span>
        </footer>
    );
};
