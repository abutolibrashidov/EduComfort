import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link2, Lightbulb, Star, TrendingDown, TrendingUp, Zap } from 'lucide-react';
import { assetUrl } from '../../../api/config';
import { SUBJECTS, initials } from './gameData';
import './games.css';

export function GameIcon({ game }) {
    if (game === 'quiz') return <Lightbulb size={26} strokeWidth={2.4} />;
    if (game === 'word-match') return <Link2 size={26} strokeWidth={2.4} />;
    if (game === 'spelling') return <span>ABC</span>;
    return (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M7 4v6M4 7h6M14 7h6M5 15l4 4M9 15l-4 4M14 15h6M14 19h6" />
        </svg>
    );
}

/** The hub's signature: the tier number inside a ring that fills towards the next tier. */
export function LevelRing({ tier, progress, label }) {
    const r = 64;
    const c = 2 * Math.PI * r;
    return (
        <div className="gm-ring" role="img" aria-label={`${tier} ${label}, ${progress}%`}>
            <svg viewBox="0 0 148 148" style={{ width: '100%', height: '100%' }} aria-hidden="true">
                <defs>
                    <linearGradient id="gmRingGrad" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#FFE29A" />
                        <stop offset="1" stopColor="#F5A524" />
                    </linearGradient>
                </defs>
                <circle cx="74" cy="74" r={r} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="8" />
                <circle className="gm-ring__fill" cx="74" cy="74" r={r} fill="none" stroke="url(#gmRingGrad)" strokeWidth="8" strokeLinecap="round"
                    strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0.02, progress / 100))} />
            </svg>
            <div className="gm-ring__core"><b>{tier}</b><small>{label}</small></div>
        </div>
    );
}

// Finish flag of the race lane, as in the design
export function CheckeredFlag({ className }) {
    return (
        <svg className={className} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <rect width="18" height="18" rx="3" fill="#FFFFFF" />
            <path d="M0 0h6v6H0zM12 0h6v6h-6zM6 6h6v6H6zM0 12h6v6H0zM12 12h6v6h-6z" fill="#1D2140" />
        </svg>
    );
}

export function FlameIcon({ size = 16 }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2c.6 3.4-2.4 5-2.4 8a2.4 2.4 0 0 0 4.8 0c0-1-.4-1.8-.4-1.8S18 10.5 18 15a6 6 0 0 1-12 0c0-5 6-7.5 6-13z" fill="#F97316" />
        </svg>
    );
}

const AVATAR_COLORS = ['#FFD27A', '#CCFBF1', '#DBEAFE', '#FCE7F3', '#FFEDD5', '#E0E7FF', '#DCFCE7'];

export function Avatar({ name, src, id = 0, size = 40 }) {
    const url = src ? assetUrl(src) : null;
    return (
        <span className="gm-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.36), '--av': AVATAR_COLORS[Math.abs(Number(id) || 0) % AVATAR_COLORS.length] }}>
            {url ? <img src={url} alt="" /> : initials(name)}
        </span>
    );
}

const LEAGUE_COLORS = { bronze: '#D08A4E', silver: '#94A3B8', gold: '#FFC233', platinum: '#5EEAD4', diamond: '#60A5FA' };
export function LeagueIcon({ league = 'bronze', size = 18 }) {
    return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" fill={LEAGUE_COLORS[league] || LEAGUE_COLORS.bronze} />
            <path d="M12 8l1.4 2.8 3 .4-2.2 2.1.5 3L12 14.9l-2.7 1.4.5-3-2.2-2.1 3-.4z" fill="#FFFFFF" />
        </svg>
    );
}

export function SubjectChips({ value, onChange, subjects = SUBJECTS }) {
    const { t } = useTranslation();
    return (
        <div className="gm-chips" role="group" aria-label={t('gm.room.subject')}>
            {subjects.map((s) => (
                <button key={s} type="button" aria-pressed={value === s} className={`gm-chip${value === s ? ' is-on' : ''}`} onClick={() => onChange(s)}>
                    {t(`gm.subj.${s}`)}
                </button>
            ))}
        </div>
    );
}

/** Ring timer: `left` and `total` in seconds. */
export function TimerRing({ left, total, color = 'var(--gm-accent)' }) {
    const r = 25;
    const c = 2 * Math.PI * r;
    const frac = Math.max(0, Math.min(1, left / total));
    return (
        <div className={`gm-timer${left <= 3 ? ' is-low' : ''}`} role="timer" aria-live="off">
            <svg width="58" height="58" viewBox="0 0 58 58" aria-hidden="true">
                <circle cx="29" cy="29" r={r} fill="none" stroke="var(--gm-soft)" strokeWidth="6" />
                <circle cx="29" cy="29" r={r} fill="none" stroke={left <= 3 ? 'var(--gm-red)' : color} strokeWidth="6" strokeLinecap="round"
                    strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: 'stroke-dashoffset .25s linear' }} />
            </svg>
            {Math.ceil(left)}
        </div>
    );
}

export function Confetti({ count = 26 }) {
    const pieces = useMemo(() => Array.from({ length: count }, (_, i) => ({
        left: `${(i * 37) % 100}%`, delay: `${(i % 9) * 0.12}s`,
        bg: ['#F5A524', '#4F46E5', '#16A34A', '#8F88FF', '#FFE29A', '#0EA5E9'][i % 6],
    })), [count]);
    return pieces.map((p, i) => <span key={i} className="gm-confetti" aria-hidden="true" style={{ left: p.left, animationDelay: p.delay, background: p.bg }} />);
}

export function Stars({ n }) {
    return (
        <div className="gm-stars" role="img" aria-label={`${n} / 3`}>
            {[0, 1, 2].map((i) => (
                <Star key={i} size={i === 1 ? 30 : 24} fill={i < n ? 'var(--gm-gold)' : 'var(--gm-line)'} stroke="none" />
            ))}
        </div>
    );
}

/** End-of-game card for solo games. */
export function SoloResult({ result, title, onAgain, onBack }) {
    const { t } = useTranslation();
    const acc = result.accuracy;
    const stars = acc >= 90 ? 3 : acc >= 60 ? 2 : acc >= 30 ? 1 : 0;
    const head = stars === 3 ? t('gm.res.great') : stars >= 2 ? t('gm.res.good') : t('gm.res.try');
    const rc = result.rating_change;
    return (
        <div className="gm-card gm-result">
            {stars >= 2 && <Confetti />}
            <div className="gm-result__medal">
                <svg width="54" height="54" viewBox="0 0 24 24" fill="none" stroke="#7A4B00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6M10 17h4" />
                </svg>
            </div>
            <Stars n={stars} />
            <h1>{head}</h1>
            <p className="gm-result__sub">{title}</p>
            <div className="gm-result__grid">
                <div className="gm-result__cell"><small>{t('gm.res.correct')}</small><b>{result.correct} / {result.total}</b></div>
                <div className="gm-result__cell"><small>{t('gm.res.xp')}</small><b>+{result.xp}</b></div>
                <div className="gm-result__cell">
                    <small>{t('gm.res.rating')}</small>
                    <b className={rc > 0 ? 'is-up' : rc < 0 ? 'is-down' : ''}>{rc > 0 ? `+${rc}` : rc}</b>
                </div>
            </div>
            {result.tier_up && (
                <div className="gm-banner"><TrendingUp size={26} />{t('gm.res.tierUp', { n: result.tier })}</div>
            )}
            {result.tier_down && (
                <div className="gm-banner"><TrendingDown size={26} />{t('gm.res.tierDown', { n: result.tier })}</div>
            )}
            <div className="gm-banner" style={{ justifyContent: 'space-between' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}><LeagueIcon league={result.league} size={26} />{t(`gm.league.${result.league}`)}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Zap size={18} />{result.rating} · {t('gm.tier', { n: result.tier })}</span>
            </div>
            <div className="gm-result__actions">
                <button type="button" className="gm-btn gm-btn--ghost" onClick={onBack}>{t('gm.res.back')}</button>
                <button type="button" className="gm-btn" onClick={onAgain}>{t('gm.res.again')}</button>
            </div>
        </div>
    );
}
