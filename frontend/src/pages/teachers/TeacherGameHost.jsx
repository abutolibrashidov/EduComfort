import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { message, Spin } from 'antd';
import { Check, ChevronRight, Crown, Play, Presentation, Square, UsersRound, X } from 'lucide-react';
import { gameError, gamesApi } from '../../api/games';
import useLiveRoom from '../students/games/useLiveRoom';
import { Confetti, SubjectChips, TimerRing } from '../students/games/gameKit';
import { Character } from '../students/games/gameCharacters';
import '../students/games/games.css';

const TILES = ['#4F46E5', '#C2410C', '#0F766E', '#BE185D'];
const KEYS = ['A', 'B', 'C', 'D'];
const COUNTS = [5, 10, 15, 20];

/** The teacher's form: subject, how many questions, how hard. */
function Setup() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [subject, setSubject] = useState('mix');
    const [count, setCount] = useState(10);
    const [tier, setTier] = useState(null);
    const [busy, setBusy] = useState(false);

    const create = () => {
        setBusy(true);
        gamesApi.createClassRoom({ subject, count, tier })
            .then((r) => navigate(`/teacher/games/${r.code}`))
            .catch((e) => message.error(t(`gm.err.${gameError(e)}`, t('gm.err.NETWORK'))))
            .finally(() => setBusy(false));
    };

    return (
        <div className="gm">
            <div className="gm-play" style={{ maxWidth: 760 }}>
                <section className="gm-hero gm-arena-bg" style={{ gridTemplateColumns: 'auto minmax(0, 1fr)' }}>
                    <span className="gm-host-badge"><Presentation size={40} strokeWidth={1.8} /></span>
                    <div className="gm-hero__body" style={{ paddingRight: 0 }}>
                        <h1 className="gm-hero__league">{t('gm.host.title')}</h1>
                        <p className="gm-hero__next">{t('gm.host.sub')}</p>
                    </div>
                </section>
                <section className="gm-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 18 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <span className="gm-panel-title" style={{ fontSize: 15 }}>{t('gm.host.subject')}</span>
                        <SubjectChips value={subject} onChange={setSubject} />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <span className="gm-panel-title" style={{ fontSize: 15 }}>{t('gm.host.count')}</span>
                        <div className="gm-chips">
                            {COUNTS.map((n) => (
                                <button key={n} type="button" className={`gm-chip${count === n ? ' is-on' : ''}`} aria-pressed={count === n} onClick={() => setCount(n)}>{n}</button>
                            ))}
                        </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <span className="gm-panel-title" style={{ fontSize: 15 }}>{t('gm.host.level')}</span>
                        <div className="gm-chips">
                            <button type="button" className={`gm-chip${tier == null ? ' is-on' : ''}`} aria-pressed={tier == null} onClick={() => setTier(null)}>{t('gm.host.auto')}</button>
                            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                                <button key={n} type="button" className={`gm-chip${tier === n ? ' is-on' : ''}`} aria-pressed={tier === n} onClick={() => setTier(n)}>{n}</button>
                            ))}
                        </div>
                    </div>
                    <button type="button" className="gm-btn gm-btn--block" onClick={create} disabled={busy} style={{ minHeight: 54, fontSize: 16 }}>
                        {busy ? <Spin size="small" /> : <Play size={18} fill="currentColor" />}{t('gm.host.create')}
                    </button>
                </section>
            </div>
        </div>
    );
}

function Leaders({ players, limit = 5 }) {
    return (
        <div className="gm-host-leaders">
            {players.slice(0, limit).map((p, i) => (
                <div key={p.id} className="gm-row" style={{ minHeight: 56 }}>
                    <span className="gm-row__rank">{i + 1}</span>
                    <Character id={p.character} size={38} />
                    <div className="gm-row__who"><b>{p.name}</b></div>
                    {p.lastPoints > 0 && <span className="gm-move is-up">+{p.lastPoints}</span>}
                    <span className="gm-row__pts">{p.score}</span>
                </div>
            ))}
        </div>
    );
}

/** The big screen: PIN and lobby, then each question, the answers, and the podium. */
function Host({ code }) {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { room, setRoom, error, now } = useLiveRoom(code);
    const [busy, setBusy] = useState(false);

    const act = (fn) => {
        setBusy(true);
        fn().then((r) => r?.code && setRoom(r)).catch((e) => message.error(t(`gm.err.${gameError(e)}`, t('gm.err.NETWORK')))).finally(() => setBusy(false));
    };
    const start = () => act(() => gamesApi.startRoom(code));
    const next = () => act(() => gamesApi.nextStep(code));
    const kick = (p) => act(() => gamesApi.kick(code, p.id));
    const end = () => { gamesApi.leaveRoom(code).catch(() => {}); navigate('/teacher/games'); };

    if (error) {
        return (
            <div className="gm"><div className="gm-card gm-center">
                <p className="gm-error">{t(`gm.err.${error}`, t('gm.err.NETWORK'))}</p>
                <button type="button" className="gm-btn" onClick={() => navigate('/teacher/games')}>{t('gm.host.newGame')}</button>
            </div></div>
        );
    }
    if (!room) return <div className="gm"><div className="gm-center"><Spin size="large" /></div></div>;

    const q = room.question;
    const left = room.phaseEndsAt ? Math.max(0, (room.phaseEndsAt - now()) / 1000) : 0;
    const playing = room.players.filter((p) => !p.left);
    const answered = playing.filter((p) => p.answered).length;

    return (
        <div className="gm" style={{ maxWidth: 1180 }}>
            <div className="gm-dark gm-host">
                <div className="gm-live-head">
                    <span className="gm-live-badge">LIVE</span>
                    <span className="gm-host-pin-sm">PIN <b>{room.code}</b></span>
                    <span style={{ flex: 1 }} />
                    <span className="gm-pill"><UsersRound size={16} />{room.players.length}</span>
                    {room.status !== 'finished' && (
                        <button type="button" className="gm-btn gm-btn--ghost gm-btn--sm" onClick={end}><Square size={14} fill="currentColor" />{t('gm.host.end')}</button>
                    )}
                </div>

                {room.status === 'lobby' && (
                    <>
                        <div className="gm-host-pin">
                            <span>{t('gm.host.pin')}</span>
                            <b>{room.code.slice(0, 3)} {room.code.slice(3)}</b>
                            <small>{t('gm.host.joinAt')}</small>
                        </div>
                        <div className="gm-host-lobby">
                            {room.players.length === 0
                                ? <p className="gm-muted" style={{ fontSize: 18 }}>{t('gm.host.waiting')}</p>
                                : room.players.map((p) => (
                                    <button key={p.id} type="button" className="gm-host-player" onClick={() => kick(p)} title={t('gm.host.kickHint')}>
                                        <Character id={p.character} size={64} />
                                        <b>{p.name}</b>
                                        <span className="gm-host-player__x"><X size={14} strokeWidth={3} /></span>
                                    </button>
                                ))}
                        </div>
                        {room.players.length > 0 && <p className="gm-muted" style={{ textAlign: 'center', fontSize: 13 }}>{t('gm.host.kickHint')}</p>}
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                            <button type="button" className="gm-btn gm-btn--yellow" style={{ minWidth: 260, minHeight: 56, fontSize: 17 }}
                                onClick={start} disabled={!room.players.length || busy}>
                                {busy ? <Spin size="small" /> : <Play size={20} fill="currentColor" />}{t('gm.host.start')}
                            </button>
                        </div>
                    </>
                )}

                {(room.status === 'preparing' || room.status === 'countdown') && (
                    <div className="gm-center" style={{ minHeight: 420 }}>
                        <h2 style={{ fontSize: 30, fontWeight: 800 }}>{t('gm.room.getReady')}</h2>
                        <div className="gm-countdown" key={Math.ceil(left)} style={{ fontSize: 160 }}>{room.status === 'preparing' ? '…' : Math.max(1, Math.ceil(left))}</div>
                        <span className="gm-chip is-on" style={{ display: 'inline-flex', alignItems: 'center' }}>
                            {t(`gm.subj.${room.subject}`)}, {t('gm.tier', { n: room.tier || 1 })}
                        </span>
                    </div>
                )}

                {q && (room.status === 'question' || room.status === 'reveal') && (
                    <>
                        <div className="gm-host-q">
                            <span className="gm-muted" style={{ fontSize: 15, fontWeight: 700 }}>{t('gm.question', { n: room.qi + 1, total: room.total })}</span>
                            <h1>{q.q}</h1>
                        </div>
                        <div className="gm-host-mid">
                            {room.status === 'question'
                                ? <TimerRing left={left} total={room.questionMs / 1000} color="var(--gm-gold)" />
                                : <span className="gm-host-check"><Check size={28} strokeWidth={3} /></span>}
                            <div className="gm-host-count"><b>{answered}</b><span>{t('gm.host.answers', { n: '' }).trim()} / {playing.length}</span></div>
                        </div>
                        <div className="gm-tiles gm-host-tiles">
                            {q.options.map((o, n) => {
                                const reveal = room.status === 'reveal';
                                const total = Math.max(1, playing.length);
                                const c = q.counts?.[n] ?? 0;
                                return (
                                    <div key={`${room.qi}-${n}`} className={`gm-tile${reveal ? (n === q.answer ? ' is-right' : ' is-dim') : ''}`} style={{ '--t-bg': TILES[n] }}>
                                        <span className="gm-tile__key" aria-hidden="true">{KEYS[n]}</span>
                                        <span style={{ flex: 1 }}>{o}</span>
                                        {reveal && <span className="gm-host-bar"><i style={{ width: `${(c / total) * 100}%` }} /><b>{c}</b></span>}
                                        {reveal && n === q.answer && <Check size={24} strokeWidth={3.2} />}
                                    </div>
                                );
                            })}
                        </div>
                        {room.status === 'reveal' && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <span className="gm-panel-title" style={{ fontSize: 15 }}><Crown size={18} color="var(--gm-gold)" />{t('gm.host.top')}</span>
                                <Leaders players={room.players} />
                            </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button type="button" className="gm-btn gm-btn--yellow" style={{ minWidth: 220, minHeight: 52 }} onClick={next} disabled={busy}>
                                {room.status === 'question' ? t('gm.host.reveal') : t('gm.host.next')}<ChevronRight size={20} />
                            </button>
                        </div>
                    </>
                )}

                {room.status === 'finished' && (
                    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 22 }}>
                        <Confetti count={40} />
                        <h1 style={{ textAlign: 'center', fontSize: 30, fontWeight: 800 }}>{t('gm.host.results')}</h1>
                        <div className="gm-podium" style={{ maxWidth: 640, margin: '0 auto', width: '100%' }}>
                            {[room.players[1], room.players[0], room.players[2]].map((p, i) => p ? (
                                <div key={p.id} className="gm-podium__col">
                                    {i === 1 && <Crown size={30} color="var(--gm-gold)" fill="var(--gm-gold)" />}
                                    <Character id={p.character} size={i === 1 ? 104 : 84} />
                                    <b style={{ fontSize: 17 }}>{p.name}</b>
                                    <small>{p.score}</small>
                                    <div className={`gm-podium__step gm-podium__step--${[2, 1, 3][i]}`} style={{ height: [110, 150, 84][i] }}>{[2, 1, 3][i]}</div>
                                </div>
                            ) : <div key={i} />)}
                        </div>
                        {room.players.length > 3 && <Leaders players={room.players.slice(3)} limit={50} />}
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                            <button type="button" className="gm-btn gm-btn--yellow" style={{ minWidth: 240 }} onClick={() => navigate('/teacher/games')}>{t('gm.host.newGame')}</button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

const TeacherGameHost = () => {
    const { code } = useParams();
    return code ? <Host code={code} /> : <Setup />;
};

export default TeacherGameHost;
