import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, useScroll, useTransform } from 'framer-motion';
import {
    ArrowRight, BookOpen, CalendarDays, Check, ClipboardCheck, Languages, LayoutDashboard, LockKeyhole,
    Megaphone, MessagesSquare, School, UserCog, UsersRound, Wallet,
} from 'lucide-react';
import EduBot from '../../../components/public/EduBot';
import { SectionLink } from '../../../components/public/PublicRoot';
import { useReducedMotion } from '../../../components/public/hooks';
import { EASE } from '../../../components/public/Reveal';

const NAV_ICONS = [LayoutDashboard, UsersRound, School, CalendarDays, Wallet, MessagesSquare, Megaphone];
const FACT_ICONS = [UserCog, LockKeyhole, Languages, BookOpen];
const BARS = [42, 58, 51, 66, 72, 63, 84];

const rise = (delay) => ({
    initial: { opacity: 0, y: 18 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.7, delay, ease: EASE },
});

/* Admin dashboard illustration. Labels mirror the real admin sidebar; the numbers are sample data. */
export const DashboardMock = () => {
    const { t } = useTranslation();
    const list = (key) => t(key, { returnObjects: true });
    const nav = list('pub.home.mock.nav');
    const kpis = list('pub.home.mock.kpis');
    const lessons = list('pub.home.mock.lessons');
    const months = list('pub.home.mock.months');

    return (
        <div className="hm-window">
            <div className="hm-window__bar">
                <div className="hm-window__dots"><span /><span /><span /></div>
                <div className="hm-window__url"><LockKeyhole size={11} />educomfort.uz/admin</div>
            </div>
            <div className="hm-app">
                <aside className="hm-app__side">
                    <div className="hm-app__org"><i>A</i>{t('pub.home.mock.org')}</div>
                    {nav.map((label, i) => {
                        const Icon = NAV_ICONS[i];
                        return <div key={label} className={`hm-app__nav${i === 0 ? ' is-active' : ''}`}><Icon size={15} />{label}</div>;
                    })}
                </aside>
                <div className="hm-app__main">
                    <div className="hm-app__head">
                        <div>
                            <h3>{t('pub.home.mock.title')}</h3>
                            <small>{t('pub.home.mock.date')}</small>
                        </div>
                        <span className="hm-pill hm-pill--indigo">{t('pub.home.mock.role')}</span>
                    </div>
                    <div className="hm-kpis">
                        {kpis.map((k, i) => (
                            <div key={k.label} className="hm-kpi">
                                <small>{k.label}</small>
                                <strong>{k.value}</strong>
                                <span className={`hm-pill hm-pill--${['indigo', 'green', 'amber', 'indigo'][i]}`}>{k.note}</span>
                            </div>
                        ))}
                    </div>
                    <div className="hm-app__row">
                        <div className="hm-box">
                            <div className="hm-box__title">{t('pub.home.mock.chart')}<small>{t('pub.home.mock.chartNote')}</small></div>
                            <div className="hm-bars">
                                {BARS.map((h, i) => <span key={i} style={{ height: `${h}%`, animationDelay: `${0.5 + i * 0.06}s` }} />)}
                            </div>
                            <div className="hm-bars__x">{months.map((m) => <span key={m}>{m}</span>)}</div>
                        </div>
                        <div className="hm-box">
                            <div className="hm-box__title">{t('pub.home.mock.today')}<small>{lessons.length}</small></div>
                            <div className="hm-list">
                                {lessons.map((l) => (
                                    <div key={l.time} className="hm-list__row">
                                        <span className="hm-list__time">{l.time}</span>
                                        <div><b>{l.title}</b><small>{l.room}</small></div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

const HomeHero = () => {
    const { t } = useTranslation();
    const reduced = useReducedMotion();
    const stageRef = useRef(null);
    const { scrollYProgress } = useScroll({ target: stageRef, offset: ['start end', 'start 0.25'] });
    // The product shot starts tilted back and settles flat as it scrolls into view.
    const rotateX = useTransform(scrollYProgress, [0, 1], [14, 0]);
    const scale = useTransform(scrollYProgress, [0, 1], [0.94, 1]);
    const checks = t('pub.home.hero.checks', { returnObjects: true });
    const facts = t('pub.home.facts', { returnObjects: true });

    return (
        <section className="hm-hero" aria-labelledby="hm-hero-title">
            <div className="hm-hero__bg" aria-hidden="true">
                <div className="hm-hero__grid" />
                <div className="hm-hero__glow" />
            </div>
            <div className="hm-wrap">
                <motion.div {...rise(0)}>
                    <SectionLink id="solutions" className="hm-announce">
                        <span className="hm-pill hm-pill--indigo">{t('pub.home.hero.badgeTag')}</span>
                        {t('pub.home.hero.badge')}
                        <ArrowRight size={14} aria-hidden="true" />
                    </SectionLink>
                </motion.div>
                <motion.h1 id="hm-hero-title" {...rise(0.08)}>
                    {t('pub.home.hero.title')} <span className="hm-grad">{t('pub.home.hero.titleAccent')}</span>
                </motion.h1>
                <motion.p className="hm-hero__sub" {...rise(0.16)}>{t('pub.home.hero.sub')}</motion.p>
                <motion.div className="hm-actions" {...rise(0.24)}>
                    <Link to="/register-center?type=CENTER" className="hm-btn hm-btn--primary hm-btn--lg">
                        {t('pub.home.hero.primary')} <ArrowRight size={18} aria-hidden="true" />
                    </Link>
                    <Link to="/login" className="hm-btn hm-btn--ghost hm-btn--lg">{t('pub.home.hero.secondary')}</Link>
                </motion.div>
                <motion.ul className="hm-checks" {...rise(0.32)}>
                    {checks.map((c) => <li key={c}><Check size={16} strokeWidth={2.6} aria-hidden="true" />{c}</li>)}
                </motion.ul>

                <motion.div ref={stageRef} className="hm-stage" aria-hidden="true"
                    initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, delay: 0.35, ease: EASE }}>
                    <motion.div className="hm-stage__frame" style={reduced ? undefined : { rotateX, scale }}>
                        <DashboardMock />
                    </motion.div>
                    <div className="hm-float hm-float--left">
                        <span className="hm-float__icon" style={{ background: 'var(--green-tint)', color: 'var(--green)' }}><ClipboardCheck size={18} /></span>
                        <div><strong>{t('pub.home.mock.floatAttend')}</strong><small>{t('pub.home.mock.floatAttendSub')}</small></div>
                    </div>
                    <div className="hm-float hm-float--right">
                        <EduBot size={44} eyeClass="hm-eye" />
                        <p>{t('pub.home.mock.bubble')}</p>
                    </div>
                </motion.div>
            </div>

            <div className="hm-wrap">
                <ul className="hm-facts">
                    {facts.map((f, i) => {
                        const Icon = FACT_ICONS[i];
                        return (
                            <li key={f.title} className="hm-fact">
                                <Icon size={20} aria-hidden="true" />
                                <div><strong>{f.title}</strong><span>{f.body}</span></div>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </section>
    );
};

export default HomeHero;
