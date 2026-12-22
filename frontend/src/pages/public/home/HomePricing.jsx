import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
    BookOpenCheck, CalendarDays, Check, ClipboardCheck, CreditCard, GraduationCap, Languages, Layers,
    MessagesSquare, Phone, Trophy, UsersRound, Wallet,
} from 'lucide-react';
import { SUPPORT_EMAIL, SUPPORT_PHONE, SUPPORT_PHONE_URL, SUPPORT_TELEGRAM, SUPPORT_TELEGRAM_URL } from '../../../components/public/Footer';
import { TelegramIcon } from '../../../components/public/BrandIcons';
import { PLANS, PLAN_PERIODS, planSaving } from '../../../constants/pricing';
import Reveal, { RevealGroup, fadeUp } from '../../../components/public/Reveal';
import WithSoon from './Soon';

const INCLUDED_ICONS = [UsersRound, CalendarDays, ClipboardCheck, GraduationCap, Wallet, MessagesSquare, Trophy, BookOpenCheck, Languages];
const SLIDER_MAX = 1200;

// "1320000" -> "1 320 000" in every language, matching how prices are written in Uzbekistan
const groupDigits = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const HomePricing = () => {
    const { t } = useTranslation();
    const [months, setMonths] = useState(1);
    const [students, setStudents] = useState(120);
    const sum = (n) => `${groupDigits(n)} ${t('pub.home.pricing.currency')}`;

    const match = useMemo(() => (PLANS.find((p) => p.limit && students <= p.limit) || PLANS[PLANS.length - 1]).id, [students]);

    const rangeFor = (plan, i) => {
        if (!plan.limit) return t('pub.home.pricing.over', { n: groupDigits(PLANS[i - 1].limit) });
        const from = i === 0 ? 0 : PLANS[i - 1].limit + 1;
        return t('pub.home.pricing.range', { from: groupDigits(from), to: groupDigits(plan.limit) });
    };
    const included = t('pub.home.pricing.included.items', { returnObjects: true });

    return (
        <section id="pricing" className="hm-section hm-pricing" aria-labelledby="hm-pricing-title">
            <div className="hm-wrap">
                <Reveal className="hm-head hm-head--center">
                    <span className="hm-eyebrow">{t('pub.home.pricing.eyebrow')}</span>
                    <h2 className="hm-h2" id="hm-pricing-title">{t('pub.home.pricing.title')}</h2>
                    <p className="hm-lead">{t('pub.home.pricing.sub')}</p>
                </Reveal>

                <Reveal className="hm-periods" role="radiogroup" aria-label={t('pub.home.pricing.period')}>
                    {PLAN_PERIODS.map((m) => (
                        <button key={m} type="button" role="radio" aria-checked={months === m}
                            className={`hm-periods__opt${months === m ? ' is-active' : ''}`} onClick={() => setMonths(m)}>
                            {t(`pub.home.pricing.periods.${m}`)}
                        </button>
                    ))}
                </Reveal>

                <Reveal className="hm-sizer">
                    <div className="hm-sizer__top">
                        <label htmlFor="hm-students">{t('pub.home.pricing.sizer')}</label>
                        <output htmlFor="hm-students" aria-live="polite">
                            {students >= SLIDER_MAX ? `${groupDigits(SLIDER_MAX)}+` : groupDigits(students)}
                        </output>
                    </div>
                    <input id="hm-students" className="hm-range" type="range" min={10} max={SLIDER_MAX} step={10}
                        value={students}
                        style={{ '--fill': `${((students - 10) / (SLIDER_MAX - 10)) * 100}%` }}
                        onChange={(e) => setStudents(Number(e.target.value))} />
                    <p className="hm-sizer__hint">{t('pub.home.pricing.sizerHint')}</p>
                </Reveal>

                <div className="hm-plans">
                    {PLANS.map((p, i) => {
                        const isMatch = p.id === match;
                        const copy = t(`pub.home.pricing.plans.${p.id}`, { returnObjects: true });
                        const saving = planSaving(p, months);
                        const flag = isMatch ? t('pub.home.pricing.match') : p.popular ? t('pub.home.pricing.popular') : null;
                        return (
                            <motion.article key={p.id} layout className={`hm-plan${isMatch ? ' is-match' : ''}`} aria-label={copy.name}>
                                {flag && <span className="hm-plan__flag">{flag}</span>}
                                <h3>{copy.name}</h3>
                                <span className="hm-plan__limit"><UsersRound size={14} aria-hidden="true" />{rangeFor(p, i)}</span>
                                <div className="hm-plan__price">
                                    {p.prices ? (
                                        <>
                                            <strong>{groupDigits(p.prices[months])}</strong>
                                            <span>{t('pub.home.pricing.currency')} {t(`pub.home.pricing.perPeriod.${months}`)}</span>
                                        </>
                                    ) : (
                                        <strong className="hm-plan__price--custom">{t('pub.home.pricing.customPrice')}</strong>
                                    )}
                                </div>
                                <div className="hm-plan__meta">
                                    {p.prices && months > 1 && <span>{t('pub.home.pricing.monthlyEq', { amount: sum(p.prices[months] / months) })}</span>}
                                    {saving > 0 && <em>{t('pub.home.pricing.save', { n: saving })}</em>}
                                </div>
                                <p className="hm-plan__desc">{copy.desc}</p>
                                <ul>{copy.features.map((f) => <li key={f}><Check size={16} strokeWidth={2.6} aria-hidden="true" /><span><WithSoon text={f} /></span></li>)}</ul>
                                {p.prices ? (
                                    <Link to={`/register-center?type=CENTER&plan=${p.id}&period=${months}`} className={`hm-btn ${isMatch ? 'hm-btn--primary' : 'hm-btn--outline-ink'}`}>
                                        {t('pub.home.pricing.cta')}
                                    </Link>
                                ) : (
                                    <a href={`mailto:${SUPPORT_EMAIL}`} className={`hm-btn ${isMatch ? 'hm-btn--primary' : 'hm-btn--outline-ink'}`}>
                                        {t('pub.home.pricing.contact')}
                                    </a>
                                )}
                            </motion.article>
                        );
                    })}
                </div>

                <ul className="hm-pricing__note">
                    <li><span><CalendarDays size={16} aria-hidden="true" />{t('pub.home.pricing.notes.monthly')}</span></li>
                    <li><span><CreditCard size={16} aria-hidden="true" />{t('pub.home.pricing.notes.pay')}</span></li>
                    <li><span><Layers size={16} aria-hidden="true" />{t('pub.home.pricing.notes.all')}</span></li>
                </ul>
                {/* Questions about a plan: call or write right here */}
                <p className="hm-pricing__contact">
                    <span>{t('pub.home.pricing.askUs')}</span>
                    <a href={SUPPORT_PHONE_URL}><Phone size={15} aria-hidden="true" />{SUPPORT_PHONE}</a>
                    <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer"><TelegramIcon size={15} />{SUPPORT_TELEGRAM}</a>
                </p>

                <Reveal className="hm-included">
                    <div>
                        <h3>{t('pub.home.pricing.included.title')}</h3>
                        <p>{t('pub.home.pricing.included.sub')}</p>
                    </div>
                    <RevealGroup as="ul" step={0.04}>
                        {included.map((item, i) => {
                            const Icon = INCLUDED_ICONS[i % INCLUDED_ICONS.length];
                            return <motion.li key={item} variants={fadeUp}><i><Icon size={16} aria-hidden="true" /></i><span><WithSoon text={item} /></span></motion.li>;
                        })}
                    </RevealGroup>
                </Reveal>
            </div>
        </section>
    );
};

export default HomePricing;
