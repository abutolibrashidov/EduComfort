import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CalendarCheck, KeyRound, Lock, Swords, Trophy, UsersRound } from 'lucide-react';
import { getCurrentUser } from '../../../api/auth';
import { gamesApi } from '../../../api/games';
import { GAME_KEYS, GAME_META } from './gameData';
import { Avatar, GameIcon, LeagueIcon, LevelRing, SubjectChips } from './gameKit';

// Which subject chips show which solo games
const GAME_SUBJECTS = { quiz: null, 'math-race': ['math'], 'word-match': ['en'], spelling: ['en'] };

const GamesHub = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const user = getCurrentUser();
    const [me, setMe] = useState(null);
    const [board, setBoard] = useState([]);
    const [subject, setSubject] = useState('mix');
    const [pin, setPin] = useState('');

    useEffect(() => {
        gamesApi.me().then(setMe).catch(() => setMe(null));
        gamesApi.leaderboard('school', 'week').then((r) => setBoard(r.rows.slice(0, 5))).catch(() => setBoard([]));
    }, []);

    const tier = me?.tier || 1;
    const shown = GAME_KEYS.filter((g) => subject === 'mix' || !GAME_SUBJECTS[g] || GAME_SUBJECTS[g].includes(subject));
    const daily = Math.min(me?.today_games || 0, me?.daily_goal || 3);
    const goal = me?.daily_goal || 3;

    const play = (game) => {
        if (me?.games?.[game]?.locked) return;
        const s = GAME_SUBJECTS[game] ? GAME_SUBJECTS[game][0] : subject;
        navigate(`/student/games/play/${game}?subject=${s}`);
    };

    return (
        <div className="gm">
            <div className="gm-hub">
                <div className="gm-hub__main">
                    <section className="gm-hero gm-arena-bg" aria-label={t('gm.rating')}>
                        <LevelRing tier={tier} progress={me?.tier_progress || 0} label={t('gm.levelWord')} />
                        <div className="gm-hero__body">
                            <p className="gm-hero__hi">{t('gm.welcome')} {user?.first_name || ''}</p>
                            <h1 className="gm-hero__league">{t(`gm.league.${me?.league || 'bronze'}`)}</h1>
                            <p className="gm-hero__next">
                                {t('gm.rating')}: <b>{me?.rating ?? 800}</b>. {tier >= 10 ? t('gm.maxTier') : t('gm.toNext', { n: me?.to_next_tier ?? 100 })}
                            </p>
                            <div className="gm-hero__stats">
                                <div className="gm-hero__stat"><b>{me?.games_played ?? 0}</b><span>{t('gm.stats.games')}</span></div>
                                <div className="gm-hero__stat"><b>{me?.wins ?? 0}</b><span>{t('gm.stats.wins')}</span></div>
                                <div className="gm-hero__stat"><b>{me?.school_rank ? `#${me.school_rank}` : '-'}</b><span>{t('gm.stats.rank')}</span></div>
                            </div>
                        </div>
                        <span className="gm-hero__crest"><LeagueIcon league={me?.league} size={48} /></span>
                    </section>

                    <form className="gm-card gm-hub-pin" onSubmit={(e) => { e.preventDefault(); if (pin.length === 6) navigate(`/student/games/join?pin=${pin}`); }}>
                        <span className="gm-mode__icon" style={{ flex: 'none' }}><KeyRound size={22} strokeWidth={2} /></span>
                        <div className="gm-hub-pin__text"><h3>{t('gm.pin.hubTitle')}</h3><p>{t('gm.pin.hubSub')}</p></div>
                        <div style={{ display: 'flex', gap: 8 }} className="gm-hub-pin__row">
                            <input className="gm-input" inputMode="numeric" placeholder="PIN" value={pin} maxLength={6} aria-label={t('gm.host.pin')}
                                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                            <button type="submit" className="gm-btn" disabled={pin.length !== 6}>{t('gm.pin.go')}</button>
                        </div>
                    </form>

                    <section className="gm-section-head"><h2>{t('gm.together')}</h2>
                        {me?.online > 0 && <span className="gm-live-dot">{t('gm.online', { n: me.online })}</span>}
                    </section>
                    <div className="gm-modes">
                        <Link to="/student/games/friends" className="gm-mode gm-mode--friends">
                            <span className="gm-mode__icon"><UsersRound size={24} strokeWidth={2} /></span>
                            <div><h3>{t('gm.friends')}</h3><p>{t('gm.friendsSub')}</p></div>
                            <ArrowRight className="gm-mode__go" size={20} />
                        </Link>
                        <Link to="/student/games/ranked" className="gm-mode gm-mode--ranked gm-arena-bg">
                            <span className="gm-mode__icon"><Swords size={24} strokeWidth={2} /></span>
                            <div><h3>{t('gm.ranked')}</h3><p>{t('gm.rankedSub')}</p></div>
                            <ArrowRight className="gm-mode__go" size={20} />
                        </Link>
                    </div>

                    <section className="gm-section-head"><h2>{t('gm.solo')}</h2></section>
                    <SubjectChips value={subject} onChange={setSubject} />
                    <div className="gm-games">
                        {shown.map((g) => {
                            const meta = GAME_META[g];
                            const lock = me?.games?.[g];
                            return (
                                <button key={g} type="button" className={`gm-card gm-game${lock?.locked ? ' is-locked' : ''}`}
                                    onClick={() => play(g)} disabled={lock?.locked} aria-disabled={lock?.locked}>
                                    <span className="gm-game__icon" style={{ '--ic-bg': meta.bg, '--ic-fg': meta.fg }}><GameIcon game={g} /></span>
                                    {lock?.locked
                                        ? <span className="gm-game__lock"><Lock size={14} /></span>
                                        : <span className="gm-tag">+{meta.xp} XP</span>}
                                    <div>
                                        <h3>{t(`gm.games.${g}`)}</h3>
                                        <p>{lock?.locked ? t('gm.locked', { n: lock.min_tier }) : g === 'quiz' ? `${t(`gm.subj.${subject}`)} · ${t('gm.tier', { n: tier })}` : t(`gm.gameSub.${g}`)}</p>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>

                <aside className="gm-hub__side">
                    <div className="gm-card gm-daily">
                        <span className="gm-daily__icon"><CalendarCheck size={22} strokeWidth={2} /></span>
                        <div className="gm-daily__body">
                            <div className="gm-daily__row">{t('gm.daily')}<small>{daily} / {goal}</small></div>
                            <span className="gm-daily__text">{daily >= goal ? t('gm.dailyDone') : t('gm.dailyText', { n: goal })} · {t('gm.weekXp', { n: me?.week_xp ?? 0 })}</span>
                            <div className="gm-bar"><span style={{ width: `${(daily / goal) * 100}%` }} /></div>
                        </div>
                    </div>

                    <div className="gm-card gm-mini-board">
                        <div className="gm-section-head">
                            <h2 className="gm-panel-title"><Trophy size={19} />{t('gm.leaderboard')}</h2>
                            <Link to="/student/games/leaderboard">{t('gm.seeAll')} ›</Link>
                        </div>
                        <p className="gm-muted" style={{ fontSize: 13 }}>{t('gm.lb.weekNote')}</p>
                        {board.length === 0 && <p className="gm-muted" style={{ fontSize: 14, padding: '8px 0' }}>{t('gm.lb.empty')}</p>}
                        {board.map((r) => (
                            <div key={r.id} className={`gm-row${r.me ? ' is-me' : ''}`}>
                                <span className="gm-row__rank">{r.rank}</span>
                                <Avatar name={r.name} src={r.avatar} id={r.id} size={36} />
                                <div className="gm-row__who"><b>{r.name}</b><small>{t('gm.tier', { n: r.tier })}</small></div>
                                <span className="gm-row__pts">{r.points} XP</span>
                            </div>
                        ))}
                    </div>
                </aside>
            </div>
        </div>
    );
};

export default GamesHub;
