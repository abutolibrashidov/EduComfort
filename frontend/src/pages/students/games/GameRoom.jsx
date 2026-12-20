import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { message, Spin } from 'antd';
import { Check, Copy, Crown, Flame, LogOut, Play, Trophy, TrendingDown, TrendingUp, X, Zap } from 'lucide-react';
import { gameError, gamesApi } from '../../../api/games';
import useLiveRoom from './useLiveRoom';
import { Confetti, LeagueIcon, SubjectChips, TimerRing } from './gameKit';
import { Character } from './gameCharacters';


// One deep tone per answer, so players can call out "the blue one" across the room
const TILES = ['#4F46E5', '#C2410C', '#0F766E', '#BE185D'];
const KEYS = ['A', 'B', 'C', 'D'];

function ClassWait({ room, onLeave }) {
    const { t } = useTranslation();
    const me = room.players.find((p) => p.id === room.me);
    return (
        <div className="gm-play gm-dark gm-center" style={{ minHeight: 460, gap: 16 }}>
            <span className="gm-live-badge">PIN {room.code}</span>
            <div className="gm-bob"><Character id={me?.character} size={132} /></div>
            <h1 style={{ fontSize: 26, fontWeight: 800 }}>{me?.name}</h1>
            <p style={{ fontSize: 17, fontWeight: 700 }}>{t('gm.pin.ready')}</p>
            <p className="gm-muted">{t('gm.pin.wait')}{room.host ? ` (${room.host})` : ''}</p>
            <div className="gm-crowd" aria-label={t('gm.host.players', { n: room.players.length })}>
                {room.players.filter((p) => p.id !== room.me).slice(0, 24).map((p) => (
                    <span key={p.id} title={p.name}><Character id={p.character} size={34} /></span>
                ))}
            </div>
            <button type="button" className="gm-btn gm-btn--ghost gm-btn--sm" onClick={onLeave}><LogOut size={16} />{t('gm.room.leave')}</button>
        </div>
    );
}

function Lobby({ room, onStart, onLeave, starting }) {
    const { t } = useTranslation();
    const isHost = room.hostId === room.me;
    const copy = () => {
        navigator.clipboard?.writeText(room.code).then(() => message.success(t('gm.room.copied'))).catch(() => {});
    };
    const changeSubject = (s) => gamesApi.setSubject(room.code, s).catch(() => {});
    return (
        <div className="gm-play gm-dark" style={{ gap: 18 }}>
            <div className="gm-live-head" style={{ justifyContent: 'space-between' }}>
                <h1 style={{ fontSize: 24, fontWeight: 800 }}>{t('gm.friends')}</h1>
                <button type="button" className="gm-btn gm-btn--ghost gm-btn--sm" onClick={onLeave}><LogOut size={16} />{t('gm.room.leave')}</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span className="gm-muted" style={{ fontSize: 14 }}>{t('gm.host.pin')}. {t('gm.room.share')}</span>
                <div className="gm-code">
                    {room.code}
                    <button type="button" className="gm-icon-btn" onClick={copy} aria-label={t('gm.room.copy')} title={t('gm.room.copy')}><Copy size={18} /></button>
                </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ fontWeight: 800 }}>{t('gm.room.subject')}</span>
                {isHost
                    ? <SubjectChips value={room.subject} onChange={changeSubject} />
                    : <span className="gm-chip is-on" style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center' }}>{t(`gm.subj.${room.subject}`)}</span>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span style={{ fontWeight: 800 }}>{t('gm.room.players', { n: room.players.length })}</span>
                <div className="gm-players">
                    {room.players.map((p) => (
                        <div key={p.id} className="gm-player">
                            <Character id={p.character} size={40} />
                            <div>
                                <b>{p.name}{p.id === room.me ? ` (${t('gm.room.you')})` : ''}</b>
                                <small style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    {p.id === room.hostId && <Crown size={13} color="var(--gm-gold)" />}
                                    {p.id === room.hostId ? t('gm.room.host') : t('gm.tier', { n: p.tier })}
                                </small>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
            <p className="gm-muted" style={{ fontSize: 14 }}>{t('gm.room.intro')}</p>
            {isHost ? (
                <>
                    <button type="button" className="gm-btn gm-btn--yellow gm-btn--block" disabled={room.players.length < 2 || starting} onClick={onStart}>
                        {starting ? <Spin size="small" /> : <Play size={20} fill="currentColor" />}{t('gm.room.start')}
                    </button>
                    {room.players.length < 2 && <p className="gm-muted" style={{ textAlign: 'center', fontSize: 14 }}>{t('gm.room.needTwo')}</p>}
                </>
            ) : (
                <div className="gm-center" style={{ padding: 12 }}><Spin /><p className="gm-muted">{t('gm.room.waitHost')}</p></div>
            )}
        </div>
    );
}

function Board({ room, compact }) {
    const { t } = useTranslation();
    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {!compact && <span style={{ fontWeight: 700, color: 'var(--gm-muted)', fontSize: 13 }}>{t('gm.room.live')}</span>}
            {room.players.map((p, i) => (
                <div key={p.id} className={`gm-row${p.id === room.me ? ' is-me' : ''}`} style={{ minHeight: 50, opacity: p.left ? 0.5 : 1 }}>
                    <span className="gm-row__rank">{i + 1}</span>
                    <Character id={p.character} size={32} />
                    <div className="gm-row__who">
                        <b>{p.name}{p.id === room.me ? ` (${t('gm.room.you')})` : ''}</b>
                        {p.left ? <small>{t('gm.room.left')}</small> : p.streak >= 3 ? <small style={{ color: '#F97316' }}><Flame size={12} /> x{p.streak}</small> : null}
                    </div>
                    {p.lastPoints > 0 && <span className="gm-move is-up">+{p.lastPoints}</span>}
                    {p.lastOk === false && <X size={16} color="#FB7185" />}
                    <span className="gm-row__pts">{p.score}</span>
                </div>
            ))}
        </div>
    );
}

function Live({ room, now, onAnswer, onLeave }) {
    const { t } = useTranslation();
    const q = room.question;
    const left = room.phaseEndsAt ? Math.max(0, (room.phaseEndsAt - now()) / 1000) : 0;
    if (room.status === 'countdown' || room.status === 'preparing') {
        return (
            <div className="gm-play gm-dark gm-center" style={{ minHeight: 420 }}>
                <span className="gm-live-badge">{room.mode === 'ranked' ? t('gm.ranked').toUpperCase() : 'LIVE'}</span>
                <h2 style={{ fontSize: 26, fontWeight: 800 }}>{t('gm.room.getReady')}</h2>
                <div className="gm-countdown" key={Math.ceil(left)}>{room.status === 'preparing' ? '…' : Math.max(1, Math.ceil(left))}</div>
                <span className="gm-chip is-on" style={{ display: 'inline-flex', alignItems: 'center' }}>{t(`gm.subj.${room.subject}`)}, {t('gm.tier', { n: room.tier || 1 })}</span>
                <div style={{ width: '100%' }}><Board room={room} compact /></div>
            </div>
        );
    }
    if (!q) return <div className="gm-center"><Spin /></div>;
    const reveal = room.status === 'reveal';
    const mine = q.myChoice;
    const answeredCount = room.players.filter((p) => p.answered && !p.left).length;
    const activeCount = room.players.filter((p) => !p.left).length;
    const me = room.players.find((p) => p.id === room.me);
    const myRank = room.players.findIndex((p) => p.id === room.me) + 1;
    const right = reveal && mine === q.answer;

    return (
        <div className="gm-play gm-dark">
            <div className="gm-live-head">
                <button type="button" className="gm-icon-btn" onClick={onLeave} aria-label={t('gm.room.leave')}><X size={18} strokeWidth={3} /></button>
                <span className="gm-live-badge">LIVE</span>
                <span style={{ flex: 1, fontWeight: 800, color: 'var(--gm-muted)', fontSize: 14 }}>{t(`gm.subj.${q.subject}`)}</span>
                <span className="gm-pill"><Zap size={15} fill="var(--gm-gold)" stroke="none" />{me?.score ?? 0}</span>
            </div>
            <div className="gm-qhead">
                {reveal ? <div style={{ width: 58 }} /> : <TimerRing left={left} total={room.questionMs / 1000} color="var(--gm-gold)" />}
                <div className="gm-qhead__text"><span>{t('gm.question', { n: room.qi + 1, total: room.total })}</span></div>
            </div>
            <div className="gm-card gm-question"><p>{q.q}</p></div>
            <div className="gm-tiles">
                {q.options.map((o, n) => {
                    const tone = TILES[n];
                    let cls = '';
                    if (reveal) cls = n === q.answer ? ' is-right' : ' is-dim';
                    else if (mine != null) cls = n === mine ? ' is-picked' : ' is-dim';
                    return (
                        <button key={`${room.qi}-${n}`} type="button" className={`gm-tile${cls}`} style={{ '--t-bg': tone }}
                            disabled={reveal || mine != null} onClick={() => onAnswer(n)}>
                            <span className="gm-tile__key" aria-hidden="true">{KEYS[n]}</span>
                            <span>{o}</span>
                            {reveal && n === q.answer && <Check size={22} strokeWidth={3.5} style={{ marginLeft: 'auto' }} />}
                        </button>
                    );
                })}
            </div>
            {!reveal && (
                <div className="gm-answered">
                    {t('gm.room.answered')}
                    <div className="gm-bar"><span style={{ width: `${(answeredCount / Math.max(1, activeCount)) * 100}%` }} /></div>
                    {answeredCount} / {activeCount}
                </div>
            )}
            {!reveal && mine != null && <p className="gm-muted" style={{ textAlign: 'center' }}>{t('gm.room.waiting')}</p>}
            {reveal && (
                <>
                    <div className={`gm-feedback ${right ? 'is-ok' : 'is-bad'}`} >
                        <div>
                            <b>{right ? `${t('gm.right')} ${t('gm.room.points', { n: q.myPoints })}` : mine == null ? t('gm.timeUp') : t('gm.wrong')}</b>
                            <span>{right ? `${t('gm.room.place', { n: myRank })}` : t('gm.answerWas', { a: q.options[q.answer] })}</span>
                        </div>
                    </div>
                    <Board room={room} />
                </>
            )}
        </div>
    );
}

function Final({ room, onAgain, onBack }) {
    const { t } = useTranslation();
    const me = room.players.find((p) => p.id === room.me);
    const top = room.players.slice(0, 3);
    const order = [top[1], top[0], top[2]];
    const outcome = me?.outcome;
    const head = room.mode === 'ranked'
        ? outcome === 'win' ? t('gm.room.win') : outcome === 'draw' ? t('gm.room.draw') : t('gm.room.lose')
        : t('gm.room.place', { n: me?.place || 1 });
    const rc = me?.ratingChange;
    return (
        <div className="gm-play gm-dark" style={{ position: 'relative', overflow: 'hidden' }}>
            {me?.place === 1 && <Confetti count={34} />}
            <div className="gm-center" style={{ padding: '6px 0 0', gap: 8 }}>
                <div className="gm-result__medal"><Trophy size={40} strokeWidth={1.8} color="#6B3E00" /></div>
                <span className="gm-muted" style={{ fontSize: 14 }}>{t('gm.room.final')}</span>
                <h1 style={{ fontSize: 34, fontWeight: 800 }}>{head}</h1>
            </div>
            <div className="gm-podium">
                {order.map((p, i) => p ? (
                    <div key={p.id} className="gm-podium__col">
                        {i === 1 && <Crown size={24} color="var(--gm-gold)" fill="var(--gm-gold)" />}
                        <Character id={p.character} size={i === 1 ? 72 : 58} />
                        <b>{p.name}</b>
                        <small>{p.score}</small>
                        <div className={`gm-podium__step gm-podium__step--${[2, 1, 3][i]}`}>{[2, 1, 3][i]}</div>
                    </div>
                ) : <div key={i} />)}
            </div>
            <div className="gm-result__grid">
                <div className="gm-result__cell"><small>{t('gm.res.correct')}</small><b>{me?.correct ?? 0} / {room.total}</b></div>
                <div className="gm-result__cell"><small>{t('gm.res.xp')}</small><b>+{me?.xp ?? 0}</b></div>
                <div className="gm-result__cell">
                    <small>{t('gm.res.rating')}</small>
                    <b className={rc > 0 ? 'is-up' : rc < 0 ? 'is-down' : ''} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                        {rc > 0 ? <TrendingUp size={18} /> : rc < 0 ? <TrendingDown size={18} /> : null}{rc == null ? '…' : rc > 0 ? `+${rc}` : rc}
                    </b>
                </div>
            </div>
            {me?.newRating != null && room.mode === 'ranked' && (
                <div className="gm-banner" style={{ justifyContent: 'center' }}>
                    <LeagueIcon league={me.newLeague} size={24} />
                    {t('gm.rating')}: {me.newRating}
                </div>
            )}
            {room.players.length > 3 && <Board room={room} compact />}
            <div className="gm-result__actions">
                <button type="button" className="gm-btn gm-btn--ghost" onClick={onBack}>{t('gm.res.back')}</button>
                <button type="button" className="gm-btn gm-btn--yellow" onClick={onAgain}>{t('gm.room.playAgain')}</button>
            </div>
        </div>
    );
}

const GameRoom = () => {
    const { code } = useParams();
    const navigate = useNavigate();
    const { t } = useTranslation();
    const { room, setRoom, pick, error, now } = useLiveRoom(code);
    const [starting, setStarting] = useState(false);
    const statusRef = useRef(null);
    useEffect(() => { statusRef.current = room?.status; }, [room?.status]);

    // Leaving the page while still in the lobby frees the seat at once
    useEffect(() => () => {
        if (statusRef.current === 'lobby') gamesApi.leaveRoom(code).catch(() => {});
    }, [code]);

    const back = () => navigate('/student/games');
    const leave = () => { gamesApi.leaveRoom(code).catch(() => {}); back(); };
    const start = () => {
        setStarting(true);
        gamesApi.startRoom(code).then(setRoom).catch((e) => message.error(t(`gm.err.${gameError(e)}`, t('gm.err.NETWORK')))).finally(() => setStarting(false));
    };
    const onAnswer = (choice) => {
        if (!room || room.status !== 'question') return;
        pick(choice);
        gamesApi.answer(code, room.qi, choice).then(setRoom).catch(() => {});
    };
    const again = () => navigate(room?.mode === 'ranked' ? '/student/games/ranked' : '/student/games/friends');

    if (error) {
        return (
            <div className="gm"><div className="gm-card gm-center">
                <p className="gm-error">{t(`gm.err.${error}`, t('gm.err.NETWORK'))}</p>
                <button type="button" className="gm-btn" onClick={back}>{t('gm.res.back')}</button>
            </div></div>
        );
    }
    if (!room) return <div className="gm"><div className="gm-center"><Spin size="large" /></div></div>;
    if (room.mode === 'class' && room.isHost) { navigate(`/teacher/games/${room.code}`, { replace: true }); return null; }
    return (
        <div className="gm">
            {room.status === 'lobby' && (room.mode === 'class'
                ? <ClassWait room={room} onLeave={leave} />
                : <Lobby room={room} onStart={start} onLeave={leave} starting={starting} />)}
            {['preparing', 'countdown', 'question', 'reveal'].includes(room.status) && <Live room={room} now={now} onAnswer={onAnswer} onLeave={leave} />}
            {room.status === 'finished' && <Final room={room} onAgain={again} onBack={back} />}
        </div>
    );
};

export default GameRoom;
