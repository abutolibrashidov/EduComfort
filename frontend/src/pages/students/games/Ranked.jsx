import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, Swords, Timer, Trophy, Zap } from 'lucide-react';
import { getCurrentUser } from '../../../api/auth';
import { gameError, gamesApi } from '../../../api/games';
import { Avatar, LeagueIcon } from './gameKit';

const Ranked = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const user = getCurrentUser();
    const [me, setMe] = useState(null);
    const [state, setState] = useState({ status: 'idle' });
    const [error, setError] = useState(null);
    const timer = useRef(null);
    const searching = state.status === 'searching';

    useEffect(() => { gamesApi.me().then(setMe).catch(() => {}); }, []);

    useEffect(() => {
        if (!searching) return undefined;
        const poll = () => {
            gamesApi.matchStatus().then((s) => {
                setState(s);
                if (s.status === 'searching') timer.current = setTimeout(poll, 1000);
            }).catch(() => { timer.current = setTimeout(poll, 2000); });
        };
        timer.current = setTimeout(poll, 1000);
        return () => clearTimeout(timer.current);
    }, [searching]);

    // Found: show both players for a moment, then into the room
    useEffect(() => {
        if (state.status !== 'matched') return undefined;
        const id = setTimeout(() => navigate(`/student/games/room/${state.code}`), 1800);
        return () => clearTimeout(id);
    }, [state, navigate]);

    // Leaving the page stops the search
    const statusRef = useRef(state.status);
    useEffect(() => { statusRef.current = state.status; }, [state.status]);
    useEffect(() => () => { if (statusRef.current === 'searching') gamesApi.cancelMatch().catch(() => {}); }, []);

    const find = () => {
        setError(null);
        gamesApi.findMatch().then(setState).catch((e) => setError(gameError(e)));
    };
    const cancel = () => { gamesApi.cancelMatch().catch(() => {}); setState({ status: 'idle' }); };
    const waited = Math.floor((state.waitedMs || 0) / 1000);
    const myName = [user?.first_name, user?.last_name].filter(Boolean).join(' ');

    return (
        <div className="gm">
            <div className="gm-play gm-dark" style={{ gap: 18 }}>
                <div className="gm-live-head">
                    <button type="button" className="gm-icon-btn" onClick={() => navigate('/student/games')} aria-label={t('gm.res.back')}><ArrowLeft size={20} strokeWidth={3} /></button>
                    <h1 style={{ fontSize: 24, fontWeight: 800, flex: 1 }}>{t('gm.rk.title')}</h1>
                    {me && <span className="gm-pill" ><LeagueIcon league={me.league} />{me.rating}</span>}
                </div>

                {state.status === 'matched' ? (
                    <div className="gm-center" style={{ gap: 22 }}>
                        <h2 style={{ fontSize: 24, fontWeight: 800, color: 'var(--gm-gold)' }}>{t('gm.rk.found')}</h2>
                        <div className="gm-vs" style={{ width: '100%' }}>
                            <div className="gm-vs__who"><Avatar name={myName} src={user?.avatar} id={user?.id} size={72} /><b>{myName}</b><small>{me?.rating}</small></div>
                            <div className="gm-vs__mid">VS</div>
                            <div className="gm-vs__who"><Avatar name={state.opponent?.name} src={state.opponent?.avatar} id={7} size={72} /><b>{state.opponent?.name}</b><small>{state.opponent?.rating}</small></div>
                        </div>
                    </div>
                ) : searching ? (
                    <div className="gm-center" style={{ gap: 16 }}>
                        <div className="gm-search"><div className="gm-search__core"><Swords size={42} strokeWidth={2} /></div></div>
                        <h2 style={{ fontSize: 22, fontWeight: 800 }}>{t('gm.rk.searching')}</h2>
                        <span className="gm-pill" ><Timer size={16} />{Math.floor(waited / 60)}:{String(waited % 60).padStart(2, '0')}</span>
                        {waited >= 20 && <p className="gm-muted" style={{ maxWidth: 360 }}>{t('gm.rk.noOne')}</p>}
                        <button type="button" className="gm-btn gm-btn--ghost" onClick={cancel}>{t('gm.rk.cancel')}</button>
                    </div>
                ) : (
                    <>
                        <div className="gm-center" style={{ padding: '10px 0', gap: 12 }}>
                            <div className="gm-search__core" style={{ width: 96, height: 96 }}><Swords size={40} strokeWidth={2} /></div>
                            <p style={{ fontSize: 16, fontWeight: 700, color: 'var(--gm-muted)', maxWidth: 420 }}>{t('gm.rk.desc')}</p>
                        </div>
                        <ul className="gm-rules">
                            <li><Check size={18} color="#4ADE80" strokeWidth={2.6} />{t('gm.rk.rule1')}</li>
                            <li><Zap size={18} color="var(--gm-gold)" fill="var(--gm-gold)" />{t('gm.rk.rule2')}</li>
                            <li><Trophy size={18} color="var(--gm-gold)" />{t('gm.rk.rule3')}</li>
                        </ul>
                        {error && <p className="gm-error">{t(`gm.err.${error}`, t('gm.err.NETWORK'))}</p>}
                        <button type="button" className="gm-btn gm-btn--yellow gm-btn--block" onClick={find}><Swords size={20} />{t('gm.rk.find')}</button>
                    </>
                )}
            </div>
        </div>
    );
};

export default Ranked;
