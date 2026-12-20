import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Spin } from 'antd';
import { ArrowLeft, DoorOpen, LogIn, UsersRound } from 'lucide-react';
import { gameError, gamesApi } from '../../../api/games';
import { SubjectChips } from './gameKit';

const FriendsLobby = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const [subject, setSubject] = useState('mix');
    const [code, setCode] = useState((params.get('code') || '').replace(/\D/g, '').slice(0, 6));
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState(null);

    const create = () => {
        setBusy('create'); setError(null);
        gamesApi.createRoom(subject).then((r) => navigate(`/student/games/room/${r.code}`))
            .catch((e) => setError(gameError(e))).finally(() => setBusy(null));
    };
    // Joining goes through the PIN screen, where the player picks a nickname and a character
    const join = (e) => {
        e.preventDefault();
        if (code.length === 6) navigate(`/student/games/join?pin=${code}`);
    };

    return (
        <div className="gm">
            <div className="gm-play">
                <div className="gm-play__top">
                    <button type="button" className="gm-icon-btn" onClick={() => navigate('/student/games')} aria-label={t('gm.res.back')}><ArrowLeft size={20} strokeWidth={3} /></button>
                    <div className="gm-qhead__text"><h1>{t('gm.friends')}</h1></div>
                </div>

                <div className="gm-card" style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 18 }}>
                    <span className="gm-mode__icon" style={{ flex: 'none' }}><UsersRound size={22} strokeWidth={2} /></span>
                    <p className="gm-muted" style={{ fontSize: 14.5 }}>{t('gm.room.intro')}</p>
                </div>

                <section className="gm-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <h2 className="gm-panel-title"><DoorOpen size={20} />{t('gm.room.create')}</h2>
                    <SubjectChips value={subject} onChange={setSubject} />
                    <button type="button" className="gm-btn gm-btn--block" onClick={create} disabled={Boolean(busy)}>
                        {busy === 'create' ? <Spin size="small" /> : null}{t('gm.room.create')}
                    </button>
                </section>

                <form className="gm-card" onSubmit={join} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <h2 className="gm-panel-title"><LogIn size={20} />{t('gm.room.join')}</h2>
                    <div style={{ display: 'flex', gap: 10 }}>
                        <input className="gm-input" value={code} maxLength={6} autoComplete="off" inputMode="numeric"
                            placeholder="000000" aria-label={t('gm.host.pin')}
                            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                        <button type="submit" className="gm-btn gm-btn--yellow" disabled={Boolean(busy) || code.length !== 6}>
                            {t('gm.room.joinBtn')}
                        </button>
                    </div>
                    {error && <p className="gm-error" role="alert">{t(`gm.err.${error}`, t('gm.err.NETWORK'))}</p>}
                </form>
            </div>
        </div>
    );
};

export default FriendsLobby;
