import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { InstagramAppIcon, TelegramAppIcon } from './BrandIcons';
import { SectionLink, SiteLogo } from './PublicRoot';

import { CONTACT } from '../../config/site';

// Contacts live in config/site.js; these names stay for the pages that import them from here
export const SUPPORT_EMAIL = CONTACT.email;
export const SUPPORT_TELEGRAM = CONTACT.telegram;
export const SUPPORT_TELEGRAM_URL = CONTACT.telegramUrl;
export const SUPPORT_PHONE = CONTACT.phone;
export const SUPPORT_PHONE_URL = CONTACT.phoneUrl;
export const INSTAGRAM = CONTACT.instagram;
export const INSTAGRAM_URL = CONTACT.instagramUrl;

export const SOCIALS = [
    { label: 'Telegram', href: SUPPORT_TELEGRAM_URL, Icon: TelegramAppIcon },
    { label: 'Instagram', href: INSTAGRAM_URL, Icon: InstagramAppIcon },
];

const Footer = () => {
    const { t } = useTranslation();
    const columns = [
        {
            title: t('pub.footer.product'),
            links: [
                { section: 'features', label: t('pub.nav.features') },
                { section: 'pricing', label: t('pub.nav.pricing') },
                { section: 'solutions', label: t('pub.nav.solutions') },
            ],
        },
        {
            title: t('pub.footer.company'),
            links: [
                { section: 'how', label: t('pub.footer.about') },
                { href: `mailto:${SUPPORT_EMAIL}`, label: t('pub.footer.contact') },
                { href: SUPPORT_PHONE_URL, label: SUPPORT_PHONE },
            ],
        },
        {
            title: t('pub.footer.resources'),
            links: [
                { section: 'faq', label: t('pub.footer.help') },
                { to: '/login', label: t('pub.footer.signIn') },
            ],
        },
        {
            title: t('pub.footer.legal'),
            links: [
                { to: '/privacy-policy', label: t('pub.footer.privacy') },
                { to: '/terms-of-service', label: t('pub.footer.terms') },
                { to: '/privacy-policy#section-4', label: t('pub.footer.cookies') },
                { section: 'faq', label: t('pub.home.nav.faq') },
            ],
        },
    ];

    return (
        <footer className="site-footer">
            <div className="ui-container">
                <div className="site-footer__grid">
                    <div className="site-footer__brand">
                        <Link to="/" aria-label="EduComfort — home"><SiteLogo size={48} /></Link>
                        <p>{t('pub.footer.tagline')}</p>
                        <ul className="site-footer__social" aria-label={t('pub.footer.social')}>
                            {SOCIALS.map(({ label, href, Icon }) => (
                                <li key={label}>
                                    <a href={href} target="_blank" rel="noopener noreferrer" className="ui-icon-btn" aria-label={label}>
                                        <Icon size={18} />
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </div>
                    {columns.map((col) => (
                        <nav key={col.title} className="site-footer__col" aria-label={col.title}>
                            <h3>{col.title}</h3>
                            <ul>
                                {col.links.map((l) => (
                                    <li key={l.label}>
                                        {l.section && <SectionLink id={l.section}>{l.label}</SectionLink>}
                                        {l.to && <Link to={l.to}>{l.label}</Link>}
                                        {l.href && <a href={l.href}>{l.label}</a>}
                                    </li>
                                ))}
                            </ul>
                        </nav>
                    ))}
                </div>
                <div className="site-footer__bottom">
                    <p>© {new Date().getFullYear()} EduComfort. {t('pub.footer.rights')}</p>
                </div>
            </div>
        </footer>
    );
};

export default Footer;
