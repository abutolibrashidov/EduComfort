import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from '../public/hooks';
import { useMascot } from './MascotContext';
import './mascots.css';

/*
 * Oppoq — the polar bear on the ice floe in the brand panel.
 * Runs through its own routine (wave, read, nap, catch a snowflake, toss the cap)
 * and joins in when Bars reacts to the form.
 */

const INK = '#1c2b45';
const LINE = '#9db4cf';
const FUR = 'url(#pb-fur)';
const TEAL = '#19b3a6';
const SAFFRON = '#f5a524';

const ROUTINE = ['wave', 'read', 'snow', 'cap', 'sleep', 'wave', 'read'];

const sharedMood = { hide: 'hide', peek: 'hide', think: 'read', oops: 'oops', happy: 'happy' };

const PolarBear = ({ size = 280 }) => {
    const { t } = useTranslation();
    const { mood } = useMascot();
    const reduced = useReducedMotion();
    const [step, setStep] = useState(0);

    useEffect(() => {
        if (reduced) return undefined;
        const id = setInterval(() => setStep((n) => n + 1), 4600);
        return () => clearInterval(id);
    }, [reduced]);

    const act = sharedMood[mood] || (reduced ? 'idle' : ROUTINE[step % ROUTINE.length]);

    const lines = t('pub.mascot.bear.lines', { returnObjects: true });
    let bubble = null;
    if (mood === 'happy') bubble = t('pub.mascot.bear.happy');
    else if (mood === 'idle' && step % 3 === 1) bubble = lines[Math.floor(step / 3) % lines.length];

    const sleeping = act === 'sleep';
    const reading = act === 'read';
    const smile = act === 'happy' || act === 'wave' || act === 'cap';
    const arc = { transformBox: 'fill-box' };

    const leftArm = (() => {
        if (act === 'wave') return { rotate: [0, 150, 120, 150, 120, 150, 0] };
        if (act === 'happy') return { rotate: [0, 160, 140, 160] };
        if (act === 'hide') return { rotate: -155 };
        if (act === 'oops') return { rotate: 40 };
        return { rotate: 0 };
    })();
    const rightArm = (() => {
        if (act === 'happy') return { rotate: [0, -160, -140, -160] };
        if (act === 'hide') return { rotate: 155 };
        if (act === 'oops') return { rotate: -40 };
        if (act === 'cap') return { rotate: [0, -150, -150, 0] };
        return { rotate: 0 };
    })();
    const headMove = (() => {
        if (sleeping) return { rotate: 10, y: 4 };
        if (reading) return { rotate: 0, y: 6 };
        if (act === 'snow') return { rotate: [0, -8, -8, 0], y: [0, -4, -4, 0] };
        if (act === 'oops') return { rotate: [0, -10, 10, -6, 0], y: 0 };
        return { rotate: 0, y: 0 };
    })();

    return (
        <div className={`mascot-bear is-${act}`} style={{ width: size }}>
            <AnimatePresence mode="wait">
                {bubble && (
                    <motion.div key={bubble} className="mascot-bubble mascot-bubble--bear" aria-hidden="true"
                        initial={{ opacity: 0, y: 8, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.28 }}>
                        {bubble}
                    </motion.div>
                )}
            </AnimatePresence>

            <svg viewBox="0 0 280 262" width="100%" aria-hidden="true">
                <defs>
                    <radialGradient id="pb-fur" cx="45%" cy="30%" r="75%">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="100%" stopColor="#dbe7f3" />
                    </radialGradient>
                    <linearGradient id="pb-ice" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#e9f7ff" />
                        <stop offset="100%" stopColor="#8cc7ea" />
                    </linearGradient>
                </defs>

                {/* ice floe + reflection */}
                <ellipse cx={140} cy={252} rx={118} ry={8} fill="rgba(140, 199, 234, 0.25)" />
                <path d="M26 222 L254 222 L232 248 L50 248 Z" fill="url(#pb-ice)" />
                <path d="M26 222 L254 222 L244 230 L36 230 Z" fill="#f6fcff" />
                <path d="M70 236 l18 0 M170 240 l26 0" stroke="#d7efff" strokeWidth={3} strokeLinecap="round" />

                <motion.g
                    animate={act === 'happy' ? { y: [0, -26, 0, -14, 0] } : { y: 0, scaleY: reduced ? 1 : [1, 1.012, 1] }}
                    transition={act === 'happy' ? { duration: 1 } : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                    style={{ ...arc, transformOrigin: '50% 100%' }}
                >
                    {/* feet */}
                    <ellipse cx={100} cy={214} rx={26} ry={15} fill={FUR} stroke={LINE} strokeWidth={2.5} />
                    <ellipse cx={180} cy={214} rx={26} ry={15} fill={FUR} stroke={LINE} strokeWidth={2.5} />
                    <ellipse cx={100} cy={216} rx={9} ry={6} fill="#c9d8e8" />
                    <ellipse cx={180} cy={216} rx={9} ry={6} fill="#c9d8e8" />

                    {/* body */}
                    <ellipse cx={140} cy={164} rx={74} ry={60} fill={FUR} stroke={LINE} strokeWidth={2.5} />
                    <ellipse cx={140} cy={176} rx={44} ry={36} fill="#f3f8fd" />

                    {/* book */}
                    <motion.g animate={{ y: reading ? -18 : 0, rotate: reading ? -4 : 0 }} transition={{ type: 'spring', stiffness: 180, damping: 16 }}
                        style={{ ...arc, transformOrigin: '50% 50%' }}>
                        <path d="M108 172 L140 166 L172 172 L172 200 L140 194 L108 200 Z" fill={SAFFRON} stroke="#b9730e" strokeWidth={2} strokeLinejoin="round" />
                        <path d="M112 172 L140 168 L168 172 L168 196 L140 191 L112 196 Z" fill="#fffaf0" />
                        <path d="M140 168 L140 191" stroke="#e0c9a0" strokeWidth={1.5} />
                        <path d="M118 178 h16 M118 184 h14 M146 178 h16 M146 184 h12" stroke="#c7b48e" strokeWidth={1.5} strokeLinecap="round" />
                        {reading && (
                            <motion.path d="M140 168 L168 172 L168 196 L140 191 Z" fill="#ffffff" stroke="#e0c9a0" strokeWidth={1}
                                animate={{ scaleX: [1, -1] }} transition={{ duration: 0.9, repeat: Infinity, repeatDelay: 0.8 }}
                                style={{ ...arc, transformOrigin: '0% 50%' }} />
                        )}
                    </motion.g>

                    {/* scarf */}
                    <path d="M88 124 q52 26 104 0 l2 16 q-54 28 -108 0 z" fill={TEAL} stroke="#0f7f76" strokeWidth={2} />
                    <path d="M162 138 l10 40 l16 -5 l-10 -38 z" fill={TEAL} stroke="#0f7f76" strokeWidth={2} />
                    {[100, 116, 132, 148, 164, 180].map((x, i) => (
                        <path key={x} d={`M${x} ${130 + (i === 0 || i === 5 ? -2 : 3)} l4 -4 l4 4 l-4 4 z`} fill={SAFFRON} />
                    ))}

                    {/* head */}
                    <motion.g animate={headMove} transition={{ duration: act === 'snow' ? 2.4 : 0.7 }}
                        style={{ ...arc, transformOrigin: '50% 90%' }}>
                        <circle cx={96} cy={50} r={16} fill={FUR} stroke={LINE} strokeWidth={2.5} />
                        <circle cx={184} cy={50} r={16} fill={FUR} stroke={LINE} strokeWidth={2.5} />
                        <circle cx={96} cy={52} r={7} fill="#e3ecf6" />
                        <circle cx={184} cy={52} r={7} fill="#e3ecf6" />
                        <ellipse cx={140} cy={88} rx={56} ry={50} fill={FUR} stroke={LINE} strokeWidth={2.5} />
                        <ellipse cx={108} cy={104} rx={9} ry={5} fill="#ffc2d1" opacity={0.7} />
                        <ellipse cx={172} cy={104} rx={9} ry={5} fill="#ffc2d1" opacity={0.7} />

                        {/* eyes */}
                        {sleeping || act === 'hide' ? (
                            <path d="M112 84 q8 6 16 0 M152 84 q8 6 16 0" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
                        ) : act === 'happy' ? (
                            <path d="M112 86 q8 -9 16 0 M152 86 q8 -9 16 0" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
                        ) : (
                            <motion.g animate={{ y: reading ? 4 : act === 'snow' ? -4 : 0, x: act === 'snow' ? -3 : 0 }}>
                                <circle cx={120} cy={82} r={6} fill={INK} />
                                <circle cx={160} cy={82} r={6} fill={INK} />
                                <circle cx={122} cy={80} r={2} fill="#fff" />
                                <circle cx={162} cy={80} r={2} fill="#fff" />
                            </motion.g>
                        )}

                        <ellipse cx={140} cy={108} rx={26} ry={19} fill="#f7fbff" stroke={LINE} strokeWidth={2} />
                        <ellipse cx={140} cy={100} rx={10} ry={7} fill={INK} />
                        <path d={smile ? 'M140 107 v5 q-8 8 -14 1 M140 112 q8 8 14 1' : 'M140 107 v5 q-6 5 -11 1 M140 112 q6 5 11 1'}
                            stroke={INK} strokeWidth={2.5} strokeLinecap="round" fill="none" />

                        {/* graduation cap */}
                        <motion.g
                            animate={act === 'cap' ? { y: [0, -70, -70, 0], rotate: [0, 200, 340, 360] } : { y: 0, rotate: 0 }}
                            transition={{ duration: 1.6, ease: 'easeInOut' }}
                            style={{ ...arc, transformOrigin: '50% 50%' }}>
                            <path d="M106 42 L140 28 L174 42 L140 56 Z" fill="#1c2b45" />
                            <path d="M120 48 v12 q20 10 40 0 v-12 L140 56 Z" fill="#26385a" />
                            <path d="M174 42 v18" stroke={SAFFRON} strokeWidth={2.5} />
                            <circle cx={174} cy={62} r={3.5} fill={SAFFRON} />
                        </motion.g>
                    </motion.g>

                    {/* arms */}
                    <motion.g animate={leftArm} transition={{ duration: act === 'wave' ? 1.8 : 0.6 }}
                        style={{ ...arc, transformOrigin: '70% 12%' }}>
                        <ellipse cx={86} cy={170} rx={18} ry={32} fill={FUR} stroke={LINE} strokeWidth={2.5} transform="rotate(18 86 170)" />
                    </motion.g>
                    <motion.g animate={rightArm} transition={{ duration: act === 'cap' ? 1.6 : 0.6 }}
                        style={{ ...arc, transformOrigin: '30% 12%' }}>
                        <ellipse cx={194} cy={170} rx={18} ry={32} fill={FUR} stroke={LINE} strokeWidth={2.5} transform="rotate(-18 194 170)" />
                    </motion.g>

                </motion.g>

                {act === 'snow' && (
                    <motion.g initial={{ y: -40, opacity: 0, rotate: 0 }} animate={{ y: 70, opacity: [0, 1, 1, 0], rotate: 180 }}
                        transition={{ duration: 2.2, ease: 'easeIn' }} style={{ ...arc, transformOrigin: '50% 50%' }}>
                        <path d="M136 10 v16 M128 18 h16 M130 12 l12 12 M142 12 l-12 12" stroke="#ffffff" strokeWidth={2.5} strokeLinecap="round" />
                    </motion.g>
                )}

                {sleeping && [0, 1, 2].map((i) => (
                    <motion.text key={i} x={196 + i * 14} y={46 - i * 12} fill="#cfe4ff" fontWeight={800} fontSize={14 + i * 4}
                        initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0], y: -10 }}
                        transition={{ duration: 2, repeat: Infinity, delay: i * 0.4 }}>z</motion.text>
                ))}

                {act === 'oops' && (
                    <motion.text x={210} y={52} fill={SAFFRON} fontWeight={900} fontSize={30}
                        initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }}>?</motion.text>
                )}
            </svg>
        </div>
    );
};

export default PolarBear;
