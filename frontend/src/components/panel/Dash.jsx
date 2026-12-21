import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Inbox } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { findLanguage } from '../../i18n';
import '../../styles/dash.css';
import { CountUp } from './CountUp';

// Browsers ship no Uzbek date names, so Uzbek (both Latin alphabets and Cyrillic) is spelled out here.
const UZ_NAMES = {
    uz: {
        months: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'],
        days: ['yakşanba', 'duşanba', 'seşanba', 'çorşanba', 'payşanba', 'juma', 'şanba'],
    },
    'uz-Latn': {
        months: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'],
        days: ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'],
    },
    'uz-Cyrl': {
        months: ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентабр', 'октабр', 'ноябр', 'декабр'],
        days: ['якшанба', 'душанба', 'сешанба', 'чоршанба', 'пайшанба', 'жума', 'шанба'],
    },
};

const formatUz = (names, d, o) => {
    const pad = (n) => String(n).padStart(2, '0');
    if (o.month === '2-digit') return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
    const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
    const month = o.month === 'short' ? names.months[d.getMonth()].slice(0, 3) : names.months[d.getMonth()];
    const parts = [];
    if (o.weekday) parts.push(cap(o.weekday === 'short' ? names.days[d.getDay()].slice(0, 3) : names.days[d.getDay()]) + ',');
    if (o.day) parts.push(o.day === '2-digit' ? pad(d.getDate()) : d.getDate());
    if (o.month) parts.push(month);
    if (o.hour) parts.push(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
    return parts.join(' ');
};

// Date formatter in the interface language: fmt(date, { weekday: 'long', day: 'numeric', month: 'long' })
export const useDateFormat = () => {
    const { i18n } = useTranslation();
    const lang = findLanguage(i18n.language);
    return (date, options = {}) => {
        const d = date ? new Date(date) : new Date();
        if (Number.isNaN(d.getTime())) return '';
        const names = UZ_NAMES[lang.code];
        return names ? formatUz(names, d, options) : new Intl.DateTimeFormat(lang.intl, options).format(d);
    };
};

/*
 * Building blocks shared by every role's dashboard, so all panels read as one product.
 * Styles live in styles/panel.css (.pn-hero, .pn-stat, .pn-card ...) and styles/dash.css.
 */

// Dark hero band at the top of a dashboard: greeting, one line of context, optional side facts
// ({ label, value, note, noteTone }; the note is a small line under the value, e.g. "Ertaga";
// noteTone "live" shows it green with a pulsing dot, e.g. "Dars bo'lyapti").
export const DashHero = ({ eyebrow, title, sub, facts = [], actions }) => (
    <section className="pn-hero dash-hero">
        <div className="dash-hero__main">
            {eyebrow && <span className="pn-eyebrow">{eyebrow}</span>}
            <h2>{title}</h2>
            {sub && <p>{sub}</p>}
            {actions && <div className="dash-hero__actions">{actions}</div>}
        </div>
        {facts.length > 0 && (
            <dl className="dash-hero__facts">
                {facts.map((f) => (
                    <div key={f.label}>
                        <dt>{f.label}</dt>
                        <dd><CountUp value={f.value} /></dd>
                        {f.note && <dd className={`dash-hero__note${f.noteTone ? ` dash-hero__note--${f.noteTone}` : ''}`}>{f.note}</dd>}
                    </div>
                ))}
            </dl>
        )}
    </section>
);

// Headline numbers. Each tile: label, value, optional note and link.
// `columns` fixes the tile count per row on wide screens (2 per row on small ones)
export const StatGrid = ({ items, columns }) => (
    <div className={`pn-stats${columns ? ` pn-stats--${columns}` : ''}`}>
        {items.map(({ label, value, note, icon: Icon, to }) => {
            const body = (
                <>
                    <div className="pn-stat__top">
                        <span>{label}</span>
                        {Icon && <span className="pn-stat__icon"><Icon size={17} strokeWidth={2} aria-hidden="true" /></span>}
                    </div>
                    <div className="pn-stat__value">{value == null ? '—' : <CountUp value={value} />}</div>
                    {note && <div className="pn-stat__note">{note}</div>}
                    {to && <ArrowUpRight className="dash-stat__go" size={16} aria-hidden="true" />}
                </>
            );
            return to
                ? <Link key={label} to={to} className="pn-stat dash-stat--link">{body}</Link>
                : <div key={label} className="pn-stat">{body}</div>;
        })}
    </div>
);

// A titled white panel; `action` is a { label, to } link in the corner.
export const DashCard = ({ title, action, extra, children, className = '', flush }) => (
    <section className={`pn-card dash-card ${className}`}>
        {(title || action || extra) && (
            <div className="pn-card__head">
                <h3>{title}</h3>
                {extra}
                {action && <Link to={action.to} className="dash-link">{action.label}<ArrowRight size={15} aria-hidden="true" /></Link>}
            </div>
        )}
        <div className={flush ? 'dash-card__flush' : 'pn-card__body'}>{children}</div>
    </section>
);

// Grid of shortcut tiles: [{ icon, label, to }]
export const QuickActions = ({ items }) => (
    <div className="dash-actions">
        {items.map(({ icon: Icon, label, to }) => (
            <Link key={to + label} to={to} className="dash-action">
                <span className="dash-action__icon"><Icon size={18} strokeWidth={2} aria-hidden="true" /></span>
                <span>{label}</span>
                <ArrowRight className="dash-action__go" size={15} aria-hidden="true" />
            </Link>
        ))}
    </div>
);

export const DashEmpty = ({ icon: Icon = Inbox, title, sub, action }) => (
    <div className="pn-empty">
        <Icon size={30} strokeWidth={1.6} aria-hidden="true" />
        {title && <strong>{title}</strong>}
        {sub && <span>{sub}</span>}
        {action}
    </div>
);

// Two-column dashboard body: main (wide) and side
export const DashColumns = ({ main, side }) => (
    <div className="dash-cols">
        <div className="dash-cols__main">{main}</div>
        <div className="dash-cols__side">{side}</div>
    </div>
);

export const DashSkeleton = () => (
    <div className="dash-skeleton" aria-busy="true">
        <div className="dash-skeleton__hero" />
        <div className="dash-skeleton__row">{Array.from({ length: 4 }).map((_, i) => <div key={i} />)}</div>
        <div className="dash-skeleton__body" />
    </div>
);
