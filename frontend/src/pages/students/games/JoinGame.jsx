import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Spin } from 'antd';
import { ArrowLeft, Check, UsersRound } from 'lucide-react';
import { getCurrentUser } from '../../../api/auth';
import { gameError, gamesApi } from '../../../api/games';
import { CHARACTER_IDS, Character } from './gameCharacters';
import './games.css';

/** Join a live game with its PIN (class game or a friend's room), then pick a nickname and a character. */
const JoinGame = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const user = getCurrentUser();
    const [pin, setPin] = useState((params.get('pin') || '').replace(/\D/g, '').slice(0, 6));
    const [room, setRoom] = useState(null);
    const [nickname, setNickname] = useState(user?.first_name || '');
    const [character, setCharacter] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    // The last nickname and character are offered again
    useEffect(() => {
        gamesApi.me().then((me) => {
            if (me.nickname) setNickname(me.nickname);
            setCharacter((c) => c || me.character);
        }).catch(() => {});
    }, []);

    const check = (code) => {
        setBusy(true); setError(null);
        gamesApi.peekRoom(code).then((r) => {
            if (!r.joinable) setError(r.status === 'lobby' ? 'ROOM_FULL' : 'ROOM_STARTED');
            else setRoom(r);
        }).catch((e) => setError(gameError(e))).finally(() => setBusy(false));
    };
    // A PIN in the link (?pin=…) goes straight to the second step
    useEffect(() => {
        const fromLink = (params.get('pin') || '').replace(/\D/g, '');
        if (fromLink.length === 6) check(fromLink);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const submitPin = (e) => {
        e.preventDefault();
        if (pin.length === 6) check(pin);
    };
    const join = (e) => {
        e.preventDefault();
        setBusy(true); setError(null);
        gamesApi.joinRoom(room.code, { nickname: nickname.trim(), character: character || CHARACTER_IDS[0] })
            .then((r) => navigate(`/student/games/room/${r.code}`))
            .catch((err) => setError(gameError(err))).finally(() => setBusy(false));
    };
    const nickOk = nickname.trim().length >= 2;

    return (
        <div className="gm">
            <div className="gm-play">
                <div className="gm-play__top">
                    <button type="button" className="gm-icon-btn" onClick={() => (room ? setRoom(null) : navigate('/student/games'))} aria-label={t('gm.res.back')}>
                        <ArrowLeft size={20} strokeWidth={2.4} />
                    </button>
                    <div className="gm-qhead__text"><h1>{t('gm.pin.title')}</h1></div>
                </div>

                {!room ? (
                    <form className="gm-dark gm-pin" onSubmit={submitPin}>
                        <label htmlFor="gm-pin-input" className="gm-pin__label">{t('gm.pin.enter')}</label>
                        <input id="gm-pin-input" className="gm-pin__input" inputMode="numeric" autoComplete="off" autoFocus
                            value={pin} maxLength={6} placeholder="000000"
                            onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(null); }} />
                        {error && <p className="gm-error" role="alert">{t(`gm.err.${error}`, t('gm.err.NETWORK'))}</p>}
                        <button type="submit" className="gm-btn gm-btn--yellow gm-btn--block" disabled={pin.length !== 6 || busy}>
                            {busy ? <Spin size="small" /> : null}{t('gm.pin.go')}
                        </button>
                        <p className="gm-muted" style={{ fontSize: 13.5, textAlign: 'center' }}>{t('gm.pin.hint')}</p>
                    </form>
                ) : (
                    <form className="gm-card gm-join" onSubmit={join}>
                        <div className="gm-join__room">
                            <span className="gm-mode__icon"><UsersRound size={22} strokeWidth={2} /></span>
                            <div>
                                <b>{room.host ? t('gm.pin.host', { name: room.host }) : t('gm.friends')}</b>
                                <small>PIN {room.code}, {t(`gm.subj.${room.subject}`)}, {t('gm.pin.players', { n: room.players })}</small>
                            </div>
                        </div>

                        <div className="gm-join__me">
                            <Character id={character} size={88} />
                            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                                <label htmlFor="gm-nick" className="gm-panel-title" style={{ fontSize: 15 }}>{t('gm.pin.nick')}</label>
                                <input id="gm-nick" className="gm-input gm-input--text" value={nickname} maxLength={20}
                                    placeholder={t('gm.pin.nickPh')} onChange={(e) => { setNickname(e.target.value); setError(null); }} />
                            </div>
                        </div>

                        <fieldset className="gm-chars">
                            <legend className="gm-panel-title" style={{ fontSize: 15 }}>{t('gm.pin.pick')}</legend>
                            <div className="gm-chars__grid">
                                {CHARACTER_IDS.map((id) => (
                                    <button key={id} type="button" className={`gm-char${character === id ? ' is-on' : ''}`}
                                        aria-pressed={character === id} onClick={() => setCharacter(id)} title={id}>
                                        <Character id={id} size={60} />
                                        {character === id && <span className="gm-char__tick"><Check size={14} strokeWidth={3} /></span>}
                                    </button>
                                ))}
                            </div>
                        </fieldset>

                        {error && <p className="gm-error" role="alert">{t(`gm.err.${error}`, t('gm.err.NETWORK'))}</p>}
                        <button type="submit" className="gm-btn gm-btn--block" disabled={!nickOk || busy}>
                            {busy ? <Spin size="small" /> : null}{t('gm.pin.join')}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
};

export default JoinGame;
