import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Spin } from 'antd';
import { Check, Clock3, X } from 'lucide-react';
import { getCurrentUser } from '../../../api/auth';
import { gameError, gamesApi } from '../../../api/games';
import { GAME_META, SUBJECT_COLORS, initials } from './gameData';
import { CheckeredFlag, FlameIcon, GameIcon, SoloResult, TimerRing } from './gameKit';

const QUIZ_SECONDS = 20;
const LETTERS = ['A', 'B', 'C', 'D'];

/** Seconds left of a clock that restarts full whenever `resetKey` changes and ticks while `running`. */
function useCountdown(seconds, running, onEnd, resetKey) {
    const [tick, setTick] = useState({ key: resetKey, left: seconds });
    const endRef = useRef(onEnd);
    useEffect(() => { endRef.current = onEnd; });
    useEffect(() => {
        if (!running) return undefined;
        const started = Date.now();
        const id = setInterval(() => {
            const l = Math.max(0, seconds - (Date.now() - started) / 1000);
            setTick({ key: resetKey, left: l });
            if (l <= 0) { clearInterval(id); endRef.current?.(); }
        }, 200);
        return () => clearInterval(id);
    }, [running, resetKey, seconds]);
    return tick.key === resetKey ? tick.left : seconds;
}

function TopBar({ progress, onClose, right }) {
    const { t } = useTranslation();
    return (
        <div className="gm-play__top">
            <button type="button" className="gm-icon-btn" onClick={onClose} aria-label={t('gm.close')}><X size={20} strokeWidth={3} /></button>
            <div className="gm-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                <span style={{ width: `${progress * 100}%` }} />
            </div>
            {right}
        </div>
    );
}

// ───────────────────────── quiz ─────────────────────────

function Quiz({ data, onDone, onClose }) {
    const { t } = useTranslation();
    const qs = data.questions;
    const [i, setI] = useState(0);
    const [pick, setPick] = useState(null);
    const [answers, setAnswers] = useState([]);
    const q = qs[i];
    const answered = pick !== null;
    const choose = (n) => {
        if (answered) return;
        setPick(n);
        setAnswers((a) => { const next = [...a]; next[i] = n < 0 ? null : n; return next; });
    };
    const left = useCountdown(QUIZ_SECONDS, !answered, () => choose(-1), i);
    const next = () => {
        if (i + 1 >= qs.length) onDone(answers);
        else { setI(i + 1); setPick(null); }
    };
    const [sbg, sfg] = SUBJECT_COLORS[q.subject] || SUBJECT_COLORS.mix;
    const right = answered && pick === q.answer;

    return (
        <div className="gm-play">
            <TopBar progress={(i + (answered ? 1 : 0)) / qs.length} onClose={onClose} />
            <div className="gm-qhead">
                <TimerRing left={left} total={QUIZ_SECONDS} />
                <div className="gm-qhead__text"><span>{t('gm.question', { n: i + 1, total: qs.length })}</span><h1>{t('gm.games.quiz')}</h1></div>
            </div>
            <div className="gm-card gm-question">
                <span className="gm-tag gm-subject-tag" style={{ background: sbg, color: sfg }}>{t(`gm.subj.${q.subject}`)}</span>
                <p>{q.q}</p>
            </div>
            <div className="gm-options">
                {q.options.map((o, n) => {
                    let cls = '';
                    if (answered) cls = n === q.answer ? ' is-right' : n === pick ? ' is-wrong' : ' is-dim';
                    return (
                        <button key={n} type="button" className={`gm-option${cls}`} disabled={answered} onClick={() => choose(n)}>
                            <span className="gm-option__letter">{LETTERS[n]}</span>{o}
                        </button>
                    );
                })}
            </div>
            {answered && (
                <div className={`gm-feedback ${right ? 'is-ok' : 'is-bad'}`} role="status">
                    <div>
                        <b>{right ? t('gm.right') : pick < 0 ? t('gm.timeUp') : t('gm.wrong')}</b>
                        {!right && <span>{t('gm.answerWas', { a: q.options[q.answer] })}</span>}
                    </div>
                    <button type="button" className={`gm-btn ${right ? 'gm-btn--green' : 'gm-btn--red'}`} onClick={next} autoFocus>
                        {i + 1 >= qs.length ? t('gm.finish') : t('gm.next')}
                    </button>
                </div>
            )}
        </div>
    );
}

// ───────────────────────── maths race ─────────────────────────

const RACE_GOAL = 25;

function MathRace({ data, onDone, onClose }) {
    const { t } = useTranslation();
    const cards = data.cards;
    const [i, setI] = useState(0);
    const [answers, setAnswers] = useState([]);
    const [score, setScore] = useState(0);
    const [combo, setCombo] = useState(0);
    const [last, setLast] = useState(null);
    const doneRef = useRef(false);
    const answersRef = useRef([]);
    const finish = useCallback(() => {
        if (doneRef.current) return;
        doneRef.current = true;
        onDone(answersRef.current);
    }, [onDone]);
    const left = useCountdown(data.seconds, true, finish, 'race');
    const card = cards[i];

    const answer = (v) => {
        if (doneRef.current || !card) return;
        const ok = v === card.correct;
        const nextCombo = ok ? combo + 1 : 0;
        setScore((s) => s + (ok ? 10 + (nextCombo >= 3 ? 5 : 0) : 0));
        setCombo(nextCombo);
        setLast({ ok, msg: ok ? `${t('gm.right')} +${10 + (nextCombo >= 3 ? 5 : 0)}` : card.correct ? t('gm.wrong') : card.fix });
        const next = [...answers, v];
        setAnswers(next);
        answersRef.current = next;
        if (i + 1 >= cards.length) finish(); else setI(i + 1);
    };

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === 'ArrowLeft') answer(false);
            if (e.key === 'ArrowRight') answer(true);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });

    const user = getCurrentUser();
    const myName = [user?.first_name, user?.last_name].filter(Boolean).join(' ');
    const correctCount = answers.filter((a, n) => a === cards[n].correct).length;
    const pos = Math.min(92, 6 + (correctCount / RACE_GOAL) * 86);

    return (
        <div className="gm-play">
            <TopBar progress={left / data.seconds} onClose={onClose}
                right={<span className="gm-pill" style={{ color: left <= 10 ? 'var(--gm-red)' : undefined }}><Clock3 size={17} strokeWidth={2.6} color="#C2410C" />0:{String(Math.ceil(left)).padStart(2, '0')}</span>} />
            <div className="gm-qhead"><div className="gm-qhead__text"><span>{t('gm.gameSub.math-race')}</span><h1>{t('gm.games.math-race')}</h1></div></div>
            <div className="gm-card gm-track">
                <div className="gm-lane-row">
                    <span className="gm-lane-row__name">{t('gm.room.you')}</span>
                    <div className="gm-lane" style={{ '--x': `${pos}%` }}>
                        <span className="gm-lane__dash" aria-hidden="true" />
                        <CheckeredFlag className="gm-lane__flag" />
                        <span className="gm-lane__car" aria-hidden="true">{initials(myName)}</span>
                    </div>
                </div>
            </div>
            <div className="gm-race-stats">
                <div className="gm-card gm-stat"><small>{t('gm.score')}</small><b>{score}</b></div>
                <div className="gm-card gm-stat"><small style={{ display: 'flex', gap: 4, alignItems: 'center' }}><FlameIcon size={15} />{t('gm.combo')}</small><b>x{combo}</b></div>
            </div>
            <div className="gm-card gm-race-eq">
                <small>{t('gm.isRight')}</small>
                <b key={i} style={{ animation: 'gm-rise .2s ease-out' }}>{card?.eq}</b>
                <span className={`gm-race-msg ${last ? (last.ok ? 'is-ok' : 'is-bad') : ''}`}>{last?.msg || ''}</span>
            </div>
            <div className="gm-race-btns">
                <button type="button" className="gm-btn gm-btn--red" onClick={() => answer(false)}><X size={26} strokeWidth={3} />{t('gm.no')}</button>
                <button type="button" className="gm-btn gm-btn--green" onClick={() => answer(true)}><Check size={26} strokeWidth={3} />{t('gm.yes')}</button>
            </div>
        </div>
    );
}

// ───────────────────────── word match ─────────────────────────

const shuffle = (a) => { const b = [...a]; for (let k = b.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [b[k], b[j]] = [b[j], b[k]]; } return b; };

function WordMatch({ data, onDone, onClose }) {
    const { t } = useTranslation();
    const rounds = data.rounds;
    const [r, setR] = useState(0);
    const [sel, setSel] = useState({ en: null, uz: null });
    const [done, setDone] = useState([]);
    const [bad, setBad] = useState(null);
    const [mistakes, setMistakes] = useState(0);
    const pairs = useMemo(() => rounds[r] || [], [rounds, r]);
    const left = useMemo(() => shuffle(pairs.map((p) => p.key)), [pairs]);
    const right = useMemo(() => shuffle(pairs.map((p) => p.key)), [pairs]);
    const byKey = useMemo(() => Object.fromEntries(pairs.map((p) => [p.key, p])), [pairs]);
    const total = rounds.reduce((s, x) => s + x.length, 0);
    const matchedBefore = rounds.slice(0, r).reduce((s, x) => s + x.length, 0);

    const pickWord = (side, key) => {
        if (done.includes(key)) return;
        const next = { ...sel, [side]: key };
        setSel(next);
        if (next.en && next.uz) {
            if (next.en === next.uz) {
                const d = [...done, key];
                setDone(d);
                setSel({ en: null, uz: null });
                if (d.length === pairs.length) {
                    setTimeout(() => {
                        if (r + 1 >= rounds.length) onDone({ mistakes });
                        else { setR(r + 1); setDone([]); }
                    }, 450);
                }
            } else {
                setMistakes((m) => m + 1);
                setBad(next);
                setTimeout(() => { setBad(null); setSel({ en: null, uz: null }); }, 450);
            }
        }
    };
    const cls = (side, key) => {
        if (done.includes(key)) return ' is-done';
        if (bad && bad[side] === key) return ' is-bad';
        if (sel[side] === key) return ' is-sel';
        return '';
    };

    return (
        <div className="gm-play">
            <TopBar progress={(matchedBefore + done.length) / total} onClose={onClose}
                right={<span className="gm-pill" style={{ color: 'var(--gm-red)' }} title={t('gm.mistakes')}><X size={17} strokeWidth={3.2} />{mistakes}</span>} />
            <div className="gm-qhead"><div className="gm-qhead__text"><span>{t('gm.round', { n: r + 1, total: rounds.length })}</span><h1>{t('gm.games.word-match')}</h1></div></div>
            <p className="gm-muted">{t('gm.matchHint')}</p>
            <div className="gm-match">
                <div className="gm-match__col">
                    {left.map((k) => <button key={k} type="button" className={`gm-word${cls('en', k)}`} onClick={() => pickWord('en', k)} disabled={done.includes(k)}>{byKey[k].en}</button>)}
                </div>
                <div className="gm-match__col">
                    {right.map((k) => <button key={k} type="button" className={`gm-word${cls('uz', k)}`} onClick={() => pickWord('uz', k)} disabled={done.includes(k)}>{byKey[k].uz}</button>)}
                </div>
            </div>
        </div>
    );
}

// ───────────────────────── spelling ─────────────────────────

function Spelling({ data, onDone, onClose }) {
    const { t } = useTranslation();
    const words = data.words;
    const [i, setI] = useState(0);
    const [used, setUsed] = useState([]); // indexes into letters, in typed order
    const [state, setState] = useState(null); // 'ok' | 'bad'
    const [answers, setAnswers] = useState([]);
    const w = words[i];
    const typed = used.map((n) => w.letters[n]).join('');

    const advance = (value) => {
        const next = [...answers, value];
        setAnswers(next);
        setTimeout(() => {
            if (i + 1 >= words.length) onDone(next);
            else { setI(i + 1); setUsed([]); setState(null); }
        }, value === w.word ? 700 : 1400);
    };
    const tap = (n) => {
        if (state || used.includes(n)) return;
        const u = [...used, n];
        setUsed(u);
        if (u.length === w.word.length) {
            const value = u.map((k) => w.letters[k]).join('');
            setState(value === w.word ? 'ok' : 'bad');
            advance(value);
        }
    };
    const skip = () => { if (!state) { setState('bad'); advance(''); } };

    return (
        <div className="gm-play">
            <TopBar progress={(i + (state ? 1 : 0)) / words.length} onClose={onClose} />
            <div className="gm-qhead"><div className="gm-qhead__text"><span>{t('gm.question', { n: i + 1, total: words.length })}</span><h1>{t('gm.games.spelling')}</h1></div></div>
            <div className="gm-card gm-spell">
                <small>{t('gm.spellHint')}</small>
                <h2>{w.hint}</h2>
                <div className="gm-slots" aria-live="polite">
                    {w.word.split('').map((ch, n) => (
                        <button key={n} type="button" disabled={Boolean(state)} onClick={() => setUsed(used.slice(0, n))}
                            className={`gm-slot${typed[n] ? ' is-filled' : ''}${state === 'ok' ? ' is-ok' : state === 'bad' ? ' is-bad' : ''}`}>
                            {state === 'bad' ? ch : typed[n] || ''}
                        </button>
                    ))}
                </div>
                <div className="gm-letters">
                    {w.letters.map((ch, n) => <button key={n} type="button" className="gm-letter" disabled={used.includes(n) || Boolean(state)} onClick={() => tap(n)}>{ch}</button>)}
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                    <button type="button" className="gm-btn gm-btn--ghost gm-btn--sm" onClick={() => setUsed([])} disabled={!used.length || Boolean(state)}>{t('gm.clear')}</button>
                    <button type="button" className="gm-btn gm-btn--ghost gm-btn--sm" onClick={skip} disabled={Boolean(state)}>{t('gm.skip')}</button>
                </div>
            </div>
        </div>
    );
}

// ───────────────────────── runner ─────────────────────────

const GAMES = { quiz: Quiz, 'math-race': MathRace, 'word-match': WordMatch, spelling: Spelling };

const SoloGame = () => {
    const { game } = useParams();
    const [params] = useSearchParams();
    const subject = params.get('subject') || 'mix';
    const navigate = useNavigate();
    const { t } = useTranslation();
    const [data, setData] = useState(null);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    const [run, setRun] = useState(0);
    const Game = GAMES[game];

    useEffect(() => {
        if (!Game) return;
        gamesApi.startSolo(game, subject).then(setData).catch((e) => setError(gameError(e)));
    }, [game, subject, run, Game]);
    const again = () => { setData(null); setResult(null); setError(null); setRun((n) => n + 1); };

    const onDone = useCallback((answers) => {
        if (!data) return;
        gamesApi.finishSolo(data.session, answers).then(setResult).catch((e) => setError(gameError(e)));
    }, [data]);

    const back = () => navigate('/student/games');
    if (!Game) return <div className="gm"><div className="gm-center"><p>404</p></div></div>;
    if (error) {
        return (
            <div className="gm"><div className="gm-card gm-center">
                <p className="gm-error">{t(`gm.err.${error}`, t('gm.err.NETWORK'))}</p>
                <button type="button" className="gm-btn" onClick={back}>{t('gm.res.back')}</button>
            </div></div>
        );
    }
    if (result) {
        return (
            <div className="gm"><div className="gm-play">
                <SoloResult result={result} title={t(`gm.games.${game}`)} onAgain={again} onBack={back} />
            </div></div>
        );
    }
    if (!data) {
        return (
            <div className="gm"><div className="gm-center">
                <span className="gm-game__icon" style={{ '--ic-bg': GAME_META[game].bg, '--ic-fg': GAME_META[game].fg, width: 72, height: 72 }}><GameIcon game={game} /></span>
                <Spin /><p className="gm-muted">{t('gm.loading')}</p>
            </div></div>
        );
    }
    return <div className="gm"><Game key={data.session} data={data} onDone={onDone} onClose={back} /></div>;
};

export default SoloGame;
