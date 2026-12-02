import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import {
    ArrowRight, BadgeCheck, Bell, Building2, CalendarDays, Check, CircleCheck, ClipboardCheck, GraduationCap,
    HeartHandshake, KeyRound, LayoutDashboard, LockKeyhole, MessagesSquare, School, Trophy, UsersRound, Wallet,
} from 'lucide-react';
import EduBot from '../../../components/public/EduBot';
import HowDemo from './HowDemo';
import Reveal, { EASE, RevealGroup, fadeUp } from '../../../components/public/Reveal';
import WithSoon from './Soon';

const list = (t, key) => t(key, { returnObjects: true });

/* Moves the tile's radial highlight to follow the pointer (CSS reads --mx / --my). */
const spotlight = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
};

const Tile = ({ span, icon: Icon, tone, title, body, children }) => (
    <motion.article variants={fadeUp} className={`hm-tile hm-tile--${span}`} onPointerMove={spotlight}>
        <div>
            <span className={`hm-tile__icon${tone ? ` hm-tile__icon--${tone}` : ''}`}><Icon size={20} aria-hidden="true" /></span>
            <h3>{title}</h3>
            <p>{body}</p>
        </div>
        <div className="hm-tile__visual" aria-hidden="true">{children}</div>
    </motion.article>
);

const Avatar = ({ name, n }) => <span className={`hm-av hm-av--${n}`}>{name.slice(0, 1)}</span>;

const SectionHead = ({ eyebrow, title, sub, center, split, id }) => (
    <Reveal className={`hm-head${center ? ' hm-head--center' : ''}${split ? ' hm-head--split' : ''}`}>
        <div>
            <span className="hm-eyebrow">{eyebrow}</span>
            <h2 className="hm-h2" id={id}>{title}</h2>
        </div>
        {sub && <p className="hm-lead">{sub}</p>}
    </Reveal>
);

/* ---------------- Features ---------------- */
export const Features = () => {
    const { t } = useTranslation();
    const f = (k) => t(`pub.home.features.${k}`);
    const users = list(t, 'pub.home.features.users.rows');
    const week = list(t, 'pub.home.features.schedule.slots');
    const attend = list(t, 'pub.home.features.attendance.rows');
    const exam = list(t, 'pub.home.features.exams.rows');
    const pay = list(t, 'pub.home.features.payments.rows');
    const chat = list(t, 'pub.home.features.messages.chat');
    const board = list(t, 'pub.home.features.gamification.board');
    const badges = list(t, 'pub.home.features.gamification.badges');

    return (
        <section id="features" className="hm-section" aria-labelledby="hm-features-title">
            <div className="hm-wrap">
                <SectionHead id="hm-features-title" split eyebrow={f('eyebrow')} title={f('title')} sub={f('sub')} />
                <RevealGroup className="hm-bento" step={0.07}>
                    <Tile span={4} icon={KeyRound} title={f('users.title')} body={f('users.body')}>
                        <div className="hm-users">
                            <div className="hm-users__head"><span>{f('users.colName')}</span><span>{f('users.colLogin')}</span><span>{f('users.colRole')}</span></div>
                            {users.map((u, i) => (
                                <div key={u.name} className="hm-users__row">
                                    <span className="hm-users__who"><Avatar name={u.name} n={i + 1} /><span>{u.name}</span></span>
                                    <span className="hm-users__login">{u.login}</span>
                                    <span className={`hm-pill hm-pill--${['indigo', 'amber', 'green'][i % 3]}`}>{u.role}</span>
                                </div>
                            ))}
                            <div className="hm-users__toast"><CircleCheck size={16} />{f('users.toast')}</div>
                        </div>
                    </Tile>
                    <Tile span={2} icon={CalendarDays} tone="amber" title={f('schedule.title')} body={f('schedule.body')}>
                        <div className="hm-week">
                            {week.map((s, i) => (
                                <div key={`${s.time}-${i}`} className={`is-${['i', 'a', 'e', 'g', 'i', 'a'][i]}`}>
                                    <b>{s.title}</b><small>{s.time}</small>
                                </div>
                            ))}
                        </div>
                    </Tile>
                    <Tile span={2} icon={ClipboardCheck} tone="green" title={f('attendance.title')} body={f('attendance.body')}>
                        <div className="hm-attend">
                            {attend.map((name, i) => (
                                <div key={name} className="hm-attend__row">
                                    <Avatar name={name} n={(i % 5) + 1} />{name}
                                    <span className="hm-seg">
                                        <span className={i !== 2 ? 'is-yes' : ''}>{f('attendance.present')}</span>
                                        <span className={i === 2 ? 'is-no' : ''}>{f('attendance.absent')}</span>
                                    </span>
                                </div>
                            ))}
                        </div>
                    </Tile>
                    <Tile span={2} icon={GraduationCap} title={f('exams.title')} body={f('exams.body')}>
                        <div className="hm-score">
                            <div className="hm-ring" style={{ '--p': 86 }}><b>86%</b></div>
                            <ul>{exam.map((r) => <li key={r.label}><span>{r.label}</span><b>{r.value}</b></li>)}</ul>
                        </div>
                    </Tile>
                    <Tile span={2} icon={Wallet} tone="amber" title={f('payments.title')} body={f('payments.body')}>
                        <div className="hm-pay hm-list">
                            {pay.map((p, i) => (
                                <div key={p.name} className="hm-list__row">
                                    <Avatar name={p.name} n={i + 2} />
                                    <div><b>{p.name}</b><small>{p.group}</small></div>
                                    <span className={`hm-pill hm-pill--${i === 1 ? 'amber' : 'green'}`}>{i === 1 ? f('payments.pending') : f('payments.paid')}</span>
                                </div>
                            ))}
                        </div>
                    </Tile>
                    <Tile span={3} icon={MessagesSquare} title={f('messages.title')} body={f('messages.body')}>
                        <div className="hm-chat">
                            {chat.map((m, i) => <p key={m} className={i === 1 ? 'is-me' : ''}>{m}</p>)}
                            <div className="hm-chat__notice"><Bell size={15} />{f('messages.notice')}</div>
                        </div>
                    </Tile>
                    <Tile span={3} icon={Trophy} tone="amber" title={f('gamification.title')} body={<WithSoon text={f('gamification.body')} />}>
                        <div className="hm-board">
                            {board.map((b, i) => (
                                <div key={b.name} className="hm-board__row">
                                    <span className="hm-board__rank">{String(i + 1).padStart(2, '0')}</span>
                                    <Avatar name={b.name} n={i + 3} />{b.name}<em>{b.points}</em>
                                </div>
                            ))}
                        </div>
                        <div className="hm-badges">
                            {badges.map((b, i) => <span key={b} className={`hm-pill hm-pill--${['amber', 'indigo', 'green'][i]}`}><BadgeCheck size={13} />{b}</span>)}
                        </div>
                    </Tile>
                </RevealGroup>
            </div>
        </section>
    );
};

/* ---------------- AI: book → topics → exercises ---------------- */
export const AiSection = () => {
    const { t } = useTranslation();
    const steps = list(t, 'pub.home.ai.steps');
    const topics = list(t, 'pub.home.ai.topics');
    return (
        <section id="ai" className="hm-section" aria-labelledby="hm-ai-title">
            <div className="hm-wrap hm-ai">
                <Reveal>
                    <span className="hm-eyebrow">{t('pub.home.ai.eyebrow')}</span>
                    <h2 className="hm-h2" id="hm-ai-title">{t('pub.home.ai.title')}</h2>
                    <p className="hm-lead">{t('pub.home.ai.body')}</p>
                    <ol className="hm-flow">
                        {steps.map((s, i) => (
                            <li key={s.title}>
                                <span className="hm-flow__n">{i + 1}</span>
                                <div><strong>{s.title}</strong><span>{s.body}</span></div>
                            </li>
                        ))}
                    </ol>
                </Reveal>
                <Reveal delay={0.1} className="hm-ai__visual" aria-hidden="true">
                    <div className="hm-book">
                        <span className="hm-book__cover" />
                        <div>
                            <strong>{t('pub.home.ai.book')}</strong>
                            <small>{t('pub.home.ai.bookMeta')}</small>
                            <div className="hm-progress"><i /></div>
                        </div>
                        <span className="hm-pill hm-pill--green">{t('pub.home.ai.ready')}</span>
                    </div>
                    <div className="hm-topics">
                        {topics.map((tp) => (
                            <div key={tp.title} className="hm-topic">
                                <div className="hm-topic__head">{tp.title}<small>{tp.count}</small></div>
                                <ul>{tp.tags.map((tag, i) => <li key={tag} className={`hm-pill hm-pill--${['indigo', 'amber', 'green'][i % 3]}`}>{tag}</li>)}</ul>
                            </div>
                        ))}
                    </div>
                    <div className="hm-ai__bot"><EduBot size={110} eyeClass="hm-eye" /></div>
                </Reveal>
            </div>
        </section>
    );
};

/* ---------------- Panels: one product, a panel per role ---------------- */
const PANEL_ICONS = [LayoutDashboard, UsersRound, GraduationCap, HeartHandshake];

const PanelScreen = ({ index, panel }) => {
    const m = panel.mock;
    let body;
    if (index === 0) {
        body = (
            <div className="hm-mini-grid">
                {m.cards.map((c) => <div key={c.label} className="hm-kpi"><small>{c.label}</small><strong>{c.value}</strong></div>)}
                <div className="hm-box" style={{ gridColumn: '1 / -1' }}>
                    <div className="hm-box__title">{m.listTitle}</div>
                    <div className="hm-list">
                        {m.list.map((r, i) => (
                            <div key={r.title} className="hm-list__row">
                                <span className={`hm-av hm-av--${i + 1}`}>{r.title.slice(0, 1)}</span>
                                <div><b>{r.title}</b><small>{r.sub}</small></div>
                                <span className={`hm-pill hm-pill--${['green', 'indigo', 'amber'][i % 3]}`}>{r.tag}</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    } else {
        body = (
            <>
                {m.hw && (
                    <div className="hm-hw">
                        <div><b>{m.hw.title}</b><small>{m.hw.due}</small></div>
                        <span>{m.hw.action}</span>
                    </div>
                )}
                <div className="hm-app__row">
                    <div className="hm-box">
                        <div className="hm-box__title">{m.listTitle}</div>
                        <div className="hm-list">
                            {m.list.map((r) => (
                                <div key={r.title} className="hm-list__row">
                                    <span className="hm-list__time">{r.time}</span>
                                    <div><b>{r.title}</b><small>{r.sub}</small></div>
                                    {r.tag && <span className={`hm-pill hm-pill--${r.tone || 'indigo'}`}>{r.tag}</span>}
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="hm-box">
                        <div className="hm-box__title">{m.gradesTitle}</div>
                        <div className="hm-grades">
                            {m.grades.map((g, i) => <span key={i} className={`hm-grade hm-grade--${g}`}>{g}</span>)}
                        </div>
                        {m.note && <div className="hm-chat__notice" style={{ marginTop: 12 }}><Bell size={15} />{m.note}</div>}
                    </div>
                </div>
            </>
        );
    }
    return (
        <div className="hm-window">
            <div className="hm-window__bar">
                <div className="hm-window__dots"><span /><span /><span /></div>
                <div className="hm-window__url"><LockKeyhole size={11} />educomfort.uz/{panel.path}</div>
            </div>
            <div className="hm-app">
                <aside className="hm-app__side">
                    <div className="hm-app__org"><i>{panel.tab.slice(0, 1)}</i>{panel.tab}</div>
                    {panel.nav.map((label, i) => <div key={label} className={`hm-app__nav${i === 0 ? ' is-active' : ''}`}>{label}</div>)}
                </aside>
                <div className="hm-app__main">
                    <div className="hm-app__head"><div><h3>{m.hello}</h3><small>{m.date}</small></div></div>
                    {body}
                </div>
            </div>
        </div>
    );
};

export const Panels = () => {
    const { t } = useTranslation();
    const panels = list(t, 'pub.home.panels.items');
    const [active, setActive] = useState(0);
    const uid = useId();
    const onKey = (e) => {
        const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!dir) return;
        e.preventDefault();
        const next = (active + dir + panels.length) % panels.length;
        setActive(next);
        document.getElementById(`${uid}-tab-${next}`)?.focus();
    };
    const panel = panels[active];

    return (
        <section id="panels" className="hm-section hm-panels" aria-labelledby="hm-panels-title">
            <div className="hm-wrap">
                <SectionHead id="hm-panels-title" center eyebrow={t('pub.home.panels.eyebrow')} title={t('pub.home.panels.title')} sub={t('pub.home.panels.sub')} />
                <Reveal className="hm-tabs">
                    <div className="hm-tabs__list" role="tablist" aria-label={t('pub.home.panels.tabsLabel')} onKeyDown={onKey}>
                        {panels.map((p, i) => {
                            const Icon = PANEL_ICONS[i];
                            const selected = i === active;
                            return (
                                <button key={p.tab} id={`${uid}-tab-${i}`} type="button" role="tab" className="hm-tab"
                                    aria-selected={selected} aria-controls={`${uid}-panel`} tabIndex={selected ? 0 : -1}
                                    onClick={() => setActive(i)}>
                                    {selected && <motion.span layoutId={`${uid}-pill`} className="hm-tab__bg" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                                    <Icon size={16} aria-hidden="true" /><span>{p.tab}</span>
                                </button>
                            );
                        })}
                    </div>
                </Reveal>
                <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${active}`} tabIndex={0}>
                    <AnimatePresence mode="wait">
                        <motion.div key={active} className="hm-panel"
                            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
                            transition={{ duration: 0.35, ease: EASE }}>
                            <div className="hm-panel__copy">
                                <h3>{panel.title}</h3>
                                <p>{panel.body}</p>
                                <ul className="hm-panel__points">
                                    {panel.points.map((p) => <li key={p}><CircleCheck size={18} aria-hidden="true" /><span><WithSoon text={p} /></span></li>)}
                                </ul>
                            </div>
                            <div aria-hidden="true"><PanelScreen index={active} panel={panel} /></div>
                        </motion.div>
                    </AnimatePresence>
                </div>
            </div>
        </section>
    );
};

/* ---------------- Solutions: centers vs schools ---------------- */
export const Solutions = () => {
    const { t } = useTranslation();
    const center = t('pub.home.solutions.center', { returnObjects: true });
    const school = t('pub.home.solutions.school', { returnObjects: true });
    const GROUP_COLORS = ['var(--indigo-soft)', 'var(--amber)', 'var(--green)', 'var(--rose)', 'var(--indigo-pale)'];
    const CLASSES = ['1-A', '1-B', '2-A', '3-A', '4-B', '5-A', '6-A', '7-B', '8-A', '9-A', '10-B', '11-A'];

    return (
        <section id="solutions" className="hm-section" aria-labelledby="hm-solutions-title">
            <div className="hm-wrap">
                <SectionHead id="hm-solutions-title" eyebrow={t('pub.home.solutions.eyebrow')} title={t('pub.home.solutions.title')} sub={t('pub.home.solutions.sub')} split />
                <div className="hm-solutions">
                    <Reveal as="article" className="hm-sol hm-sol--center">
                        <span className="hm-sol__tag"><i><Building2 size={18} aria-hidden="true" /></i>{center.tag}</span>
                        <h3>{center.title}</h3>
                        <ul className="hm-sol__list">{center.points.map((p) => <li key={p}><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span><WithSoon text={p} /></span></li>)}</ul>
                        <div className="hm-sol__visual" aria-hidden="true">
                            <div className="hm-groups">
                                {center.groups.map((g, i) => <span key={g} className="hm-group"><i style={{ background: GROUP_COLORS[i % GROUP_COLORS.length] }} />{g}</span>)}
                            </div>
                        </div>
                        <div className="hm-sol__cta">
                            <Link to="/register-center?type=CENTER" className="hm-btn hm-btn--primary">{center.cta} <ArrowRight size={16} aria-hidden="true" /></Link>
                        </div>
                    </Reveal>
                    <Reveal as="article" delay={0.08} className="hm-sol hm-sol--school">
                        <span className="hm-sol__tag"><i><School size={18} aria-hidden="true" /></i>{school.tag}</span>
                        <h3>{school.title}</h3>
                        <ul className="hm-sol__list">{school.points.map((p) => <li key={p}><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span><WithSoon text={p} /></span></li>)}</ul>
                        <div className="hm-sol__visual" aria-hidden="true">
                            <div className="hm-classes">
                                {CLASSES.map((c, i) => <span key={c} className={[1, 4, 9].includes(i) ? 'is-on' : ''}>{c}</span>)}
                            </div>
                        </div>
                        <div className="hm-sol__cta">
                            <Link to="/register-center?type=SCHOOL" className="hm-btn hm-btn--light">{school.cta} <ArrowRight size={16} aria-hidden="true" /></Link>
                        </div>
                    </Reveal>
                </div>
            </div>
        </section>
    );
};

/* ---------------- How it works ---------------- */
export const HowItWorks = () => {
    const { t } = useTranslation();
    const steps = list(t, 'pub.home.how.steps');
    return (
        <section id="how" className="hm-section" aria-labelledby="hm-how-title">
            <div className="hm-wrap">
                <SectionHead id="hm-how-title" center eyebrow={t('pub.home.how.eyebrow')} title={t('pub.home.how.title')} sub={t('pub.home.how.sub')} />
                <RevealGroup as="ol" className="hm-steps" step={0.1}>
                    {steps.map((s, i) => (
                        <motion.li key={s.title} variants={fadeUp} className={`hm-step${i === 0 ? ' hm-step--first' : ''}`}>
                            <span className="hm-step__n" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                            <h3>{s.title}</h3>
                            <p>{s.body}</p>
                            <span className={`hm-pill hm-pill--${i === 0 ? 'amber' : 'indigo'} hm-step__who`}>{s.who}</span>
                        </motion.li>
                    ))}
                </RevealGroup>
                <HowDemo steps={steps} />
            </div>
        </section>
    );
};
