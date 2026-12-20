import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Spin } from 'antd';
import { ArrowLeft, Clock, Crown } from 'lucide-react';
import { gamesApi } from '../../../api/games';
import { Avatar, LeagueIcon } from './gameKit';

function Row({ r, unit }) {
    const { t } = useTranslation();
    return (
        <div className={`gm-row${r.me ? ' is-me' : ''}`}>
            <span className="gm-row__rank">{r.rank}</span>
            <Avatar name={r.name} src={r.avatar} id={r.id} size={38} />
            <div className="gm-row__who">
                <b>{r.name}</b>
                <small style={{ display: 'flex', alignItems: 'center', gap: 4 }}><LeagueIcon league={r.league} size={14} />{t('gm.tier', { n: r.tier })} · {t('gm.lb.games', { n: r.games })}</small>
            </div>
            <span className="gm-row__pts">{r.points}{unit ? ` ${unit}` : ''}</span>
        </div>
    );
}

const GameLeaderboard = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [scope, setScope] = useState('school');
    const [period, setPeriod] = useState('all');
    const [data, setData] = useState(null);

    useEffect(() => {
        gamesApi.leaderboard(scope, period).then(setData).catch(() => setData({ rows: [] }));
    }, [scope, period]);
    const pickScope = (s) => { if (s !== scope) { setData(null); setScope(s); } };
    const pickPeriod = (p) => { if (p !== period) { setData(null); setPeriod(p); } };

    const rows = data?.rows || [];
    const top = rows.slice(0, 3);
    const rest = rows.slice(3);
    const order = [top[1], top[0], top[2]];
    const unit = period === 'week' ? 'XP' : '';
    const me = rows.find((r) => r.me) || data?.me;

    return (
        <div className="gm">
            <div className="gm-play">
                <div className="gm-play__top">
                    <button type="button" className="gm-icon-btn" onClick={() => navigate('/student/games')} aria-label={t('gm.res.back')}><ArrowLeft size={20} strokeWidth={3} /></button>
                    <div className="gm-qhead__text" style={{ flex: 1 }}><h1>{t('gm.lb.title')}</h1></div>
                    {me && <span className="gm-pill"><LeagueIcon league={me.league} />{t(`gm.league.${me.league}`)}</span>}
                </div>
                <div className="gm-tabs" role="group">
                    {['school', 'global'].map((s) => <button key={s} type="button" aria-pressed={scope === s} className={`gm-tab${scope === s ? ' is-on' : ''}`} onClick={() => pickScope(s)}>{t(`gm.lb.${s}`)}</button>)}
                </div>
                <div className="gm-tabs" role="group">
                    {['all', 'week'].map((p) => <button key={p} type="button" aria-pressed={period === p} className={`gm-tab${period === p ? ' is-on' : ''}`} onClick={() => pickPeriod(p)}>{t(`gm.lb.${p}`)}</button>)}
                </div>
                <p className="gm-muted" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><Clock size={15} />{period === 'week' ? t('gm.lb.weekNote') : t('gm.lb.allNote')}</p>

                {!data ? <div className="gm-center"><Spin /></div> : rows.length === 0 ? (
                    <div className="gm-card gm-center"><p className="gm-muted">{t('gm.lb.empty')}</p></div>
                ) : (
                    <>
                        <div className="gm-podium" style={{ paddingTop: 6 }}>
                            {order.map((p, i) => p ? (
                                <div key={p.id} className="gm-podium__col">
                                    {i === 1 && <Crown size={24} color="var(--gm-gold)" fill="var(--gm-gold)" />}
                                    <Avatar name={p.name} src={p.avatar} id={p.id} size={i === 1 ? 62 : 54} />
                                    <b>{p.name.split(' ')[0]}</b>
                                    <small>{p.points} {unit}</small>
                                    <div className={`gm-podium__step gm-podium__step--${[2, 1, 3][i]}`}>{[2, 1, 3][i]}</div>
                                </div>
                            ) : <div key={i} />)}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            {rest.map((r) => <Row key={r.id} r={r} unit={unit} />)}
                            {data.me && <><div className="gm-muted" style={{ textAlign: 'center' }}>…</div><Row r={data.me} unit={unit} /></>}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default GameLeaderboard;
