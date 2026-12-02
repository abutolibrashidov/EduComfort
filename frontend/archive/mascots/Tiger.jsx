import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { useReducedMotion } from '../public/hooks';
import { useMascot } from './MascotContext';
import './mascots.css';

/*
 * Bars — the EduComfort AI tiger. Leans over the top edge of the auth card,
 * follows the pointer, watches what you type, hides its eyes for passwords
 * and does small tricks while nobody is typing.
 */

const INK = '#2b1b10';
const FUR = 'url(#tg-fur)';
const CREAM = '#fff8ee';
const AI_GLOW = '#38e8d6';

const TRICKS = ['wink', 'ears', 'tongue', 'tilt', 'hop', 'look', 'wink', 'ears'];

// Paw offsets from their resting spot on the card edge
const PAW_POSE = {
    rest: { l: { x: 0, y: 0, rotate: 0 }, r: { x: 0, y: 0, rotate: 0 } },
    hide: { l: { x: 18, y: -80, rotate: 14 }, r: { x: -18, y: -80, rotate: -14 } },
    peek: { l: { x: 18, y: -80, rotate: 14 }, r: { x: -4, y: -46, rotate: -32 } },
    happy: { l: { x: -14, y: -30, rotate: -28 }, r: { x: 14, y: -30, rotate: 28 } },
};

const pawPose = (mood) => PAW_POSE[mood] || PAW_POSE.rest;

const Paw = ({ cx, side, pose, spring }) => (
    <motion.g
        animate={pose[side]}
        transition={spring}
        style={{ transformBox: 'fill-box', transformOrigin: '50% 50%' }}
    >
        <ellipse cx={cx} cy={176} rx={27} ry={17} fill={FUR} stroke={INK} strokeWidth={3.5} />
        <path d={`M${cx - 9} 162 v8 M${cx} 160 v9 M${cx + 9} 162 v8`} stroke={INK} strokeWidth={3} strokeLinecap="round" />
    </motion.g>
);

const Sparkles = () => (
    <g className="tg-sparkles">
        {[[34, 40, 0], [206, 34, 0.15], [24, 110, 0.3], [216, 104, 0.1]].map(([x, y, d]) => (
            <motion.path key={`${x}-${y}`} d={`M${x} ${y - 9} L${x + 3} ${y - 3} L${x + 9} ${y} L${x + 3} ${y + 3} L${x} ${y + 9} L${x - 3} ${y + 3} L${x - 9} ${y} L${x - 3} ${y - 3} Z`}
                fill="#ffd166"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: [0, 1.2, 1], opacity: [0, 1, 0.9], rotate: [0, 45, 90] }}
                transition={{ duration: 0.7, delay: d, repeat: Infinity, repeatType: 'reverse', repeatDelay: 0.4 }}
                style={{ transformBox: 'fill-box', transformOrigin: '50% 50%' }}
            />
        ))}
    </g>
);

const Tiger = ({ size = 200 }) => {
    const { t } = useTranslation();
    const { mood, look } = useMascot();
    const reduced = useReducedMotion();
    const svgRef = useRef(null);
    const [gaze, setGaze] = useState({ x: 0, y: 0 });
    const [trickState, setTrick] = useState(null);
    const [blink, setBlink] = useState(0);
    const [tip, setTip] = useState(() => t('pub.mascot.tiger.hello'));

    const idle = mood === 'idle';

    // Pupils follow the pointer while idle
    useEffect(() => {
        if (!idle || reduced) return undefined;
        let frame = 0;
        const onMove = (e) => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const box = svgRef.current?.getBoundingClientRect();
                if (!box) return;
                const dx = e.clientX - (box.left + box.width / 2);
                const dy = e.clientY - (box.top + box.height * 0.5);
                const len = Math.hypot(dx, dy) || 1;
                const pull = Math.min(1, len / 260);
                setGaze({ x: (dx / len) * 6 * pull, y: (dy / len) * 5 * pull });
            });
        };
        window.addEventListener('pointermove', onMove, { passive: true });
        return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(frame); };
    }, [idle, reduced]);

    // Blinking + random idle tricks
    useEffect(() => {
        if (reduced) return undefined;
        const blinkId = setInterval(() => setBlink((n) => n + 1), 3800);
        return () => clearInterval(blinkId);
    }, [reduced]);

    useEffect(() => {
        if (!idle || reduced) return undefined;
        let off;
        const id = setInterval(() => {
            setTrick(TRICKS[Math.floor(Math.random() * TRICKS.length)]);
            clearTimeout(off);
            off = setTimeout(() => setTrick(null), 1500);
        }, 5200);
        return () => { clearInterval(id); clearTimeout(off); };
    }, [idle, reduced]);

    // Speech bubble: mood lines right away, idle tips every few seconds
    useEffect(() => {
        if (!idle) return undefined;
        const tips = t('pub.mascot.tiger.tips', { returnObjects: true });
        let i = 0;
        let hide = setTimeout(() => setTip(null), 4200);
        const id = setInterval(() => {
            setTip(tips[i % tips.length]);
            i += 1;
            clearTimeout(hide);
            hide = setTimeout(() => setTip(null), 4200);
        }, 9000);
        return () => { clearInterval(id); clearTimeout(hide); };
    }, [idle, t]);
    const bubble = idle ? tip : t(`pub.mascot.tiger.${mood}`);
    const trick = idle && !reduced ? trickState : null;

    const spring = reduced ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 18 };
    const pose = pawPose(mood === 'happy' ? 'happy' : mood);
    const eyesOpen = mood !== 'hide' && mood !== 'happy';

    let pupil = gaze;
    if (mood === 'watch') pupil = { x: look * 6, y: 5 };
    else if (mood === 'think') pupil = { x: 3, y: -5 };
    else if (mood === 'oops') pupil = { x: 0, y: 4 };
    else if (mood === 'peek') pupil = { x: 2, y: 4 };
    else if (trick === 'look') pupil = { x: [-6, -6, 6, 6, 0], y: 0 };

    const head = (() => {
        if (mood === 'oops') return { rotate: [0, -7, 7, -5, 5, 0], y: 2 };
        if (mood === 'happy') return { rotate: 0, y: [0, -14, 0, -8, 0] };
        if (mood === 'think') return { rotate: -6, y: 0 };
        if (mood === 'watch') return { rotate: look * 5, y: 4 };
        if (trick === 'tilt') return { rotate: [0, 12, 12, 0], y: 0 };
        if (trick === 'hop') return { rotate: 0, y: [0, -12, 0, -5, 0] };
        return { rotate: 0, y: 0 };
    })();

    const brow = mood === 'oops' ? 10 : mood === 'think' ? -6 : mood === 'watch' ? -3 : 0;

    return (
        <div className={`mascot-tiger is-${mood}`} style={{ width: size }}>
            <AnimatePresence mode="wait">
                {bubble && (
                    <motion.div key={bubble} className="mascot-bubble mascot-bubble--tiger" role="status"
                        initial={{ opacity: 0, y: 6, scale: 0.92 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.96 }} transition={{ duration: 0.25 }}>
                        {bubble}
                    </motion.div>
                )}
            </AnimatePresence>

            <svg ref={svgRef} viewBox="0 0 240 194" width="100%" aria-hidden="true" className="mascot-tiger__svg">
                <defs>
                    <radialGradient id="tg-fur" cx="50%" cy="35%" r="70%">
                        <stop offset="0%" stopColor="#ffb54a" />
                        <stop offset="100%" stopColor="#f07818" />
                    </radialGradient>
                    <filter id="tg-glow" x="-50%" y="-50%" width="200%" height="200%">
                        <feGaussianBlur stdDeviation="3" result="b" />
                        <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
                    </filter>
                </defs>

                {mood === 'happy' && <Sparkles />}

                <motion.g animate={head} transition={mood === 'oops' || trick ? { duration: 0.9 } : spring}
                    style={{ transformBox: 'fill-box', transformOrigin: '50% 90%' }}>
                    {/* ears */}
                    {[[64, -1], [176, 1]].map(([x, dir]) => (
                        <motion.g key={x}
                            animate={trick === 'ears' ? { rotate: [0, dir * 18, 0, dir * 14, 0] } : { rotate: mood === 'oops' ? dir * 22 : 0 }}
                            transition={{ duration: 0.7 }}
                            style={{ transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
                            <circle cx={x} cy={54} r={24} fill={FUR} stroke={INK} strokeWidth={3.5} />
                            <circle cx={x} cy={56} r={12} fill="#ffcfb0" />
                        </motion.g>
                    ))}

                    {/* cheek tufts */}
                    <path d="M56 116 L26 130 L54 140 L34 156 L72 156 Z" fill={FUR} stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
                    <path d="M184 116 L214 130 L186 140 L206 156 L168 156 Z" fill={FUR} stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />

                    <ellipse cx={120} cy={106} rx={76} ry={64} fill={FUR} stroke={INK} strokeWidth={3.5} />

                    {/* muzzle */}
                    <ellipse cx={103} cy={136} rx={27} ry={21} fill={CREAM} />
                    <ellipse cx={137} cy={136} rx={27} ry={21} fill={CREAM} />
                    <ellipse cx={120} cy={154} rx={19} ry={12} fill={CREAM} />

                    {/* side stripes */}
                    <path d="M46 92 q14 2 22 -3 M45 106 q12 3 21 0 M54 78 q10 4 16 -1 M194 92 q-14 2 -22 -3 M195 106 q-12 3 -21 0 M186 78 q-10 4 -16 -1"
                        stroke={INK} strokeWidth={4.5} strokeLinecap="round" fill="none" />

                    {/* forehead mark — glows when the AI is thinking */}
                    <motion.path className="tg-ai" d="M120 46 v18 M103 50 l5 14 M137 50 l-5 14"
                        strokeWidth={6} strokeLinecap="round" fill="none"
                        animate={{ stroke: mood === 'think' || mood === 'happy' ? AI_GLOW : INK }}
                        filter={mood === 'think' ? 'url(#tg-glow)' : undefined}
                        transition={{ duration: 0.4 }} />

                    {/* brows */}
                    <motion.path d="M80 76 q14 -7 27 0" stroke={INK} strokeWidth={4} strokeLinecap="round" fill="none"
                        animate={{ rotate: brow, y: mood === 'oops' ? -2 : 0 }} transition={spring}
                        style={{ transformBox: 'fill-box', transformOrigin: '50% 50%' }} />
                    <motion.path d="M133 76 q13 -7 27 0" stroke={INK} strokeWidth={4} strokeLinecap="round" fill="none"
                        animate={{ rotate: -brow, y: mood === 'oops' ? -2 : 0 }} transition={spring}
                        style={{ transformBox: 'fill-box', transformOrigin: '50% 50%' }} />

                    {/* eyes */}
                    {eyesOpen ? [94, 146].map((x) => (
                        <motion.g key={`${x}-${blink}`}
                            initial={{ scaleY: 1 }}
                            animate={{ scaleY: (trick === 'wink' && x === 146) ? [1, 0.1, 0.1, 1] : [1, 0.1, 1] }}
                            transition={{ duration: trick === 'wink' && x === 146 ? 0.8 : 0.18 }}
                            style={{ transformBox: 'fill-box', transformOrigin: '50% 50%' }}>
                            <ellipse cx={x} cy={98} rx={15} ry={16} fill="#fff" stroke={INK} strokeWidth={3} />
                            <motion.g animate={pupil} transition={trick === 'look' ? { duration: 1.4 } : { type: 'spring', stiffness: 300, damping: 22 }}>
                                <circle cx={x} cy={99} r={8} fill={INK} />
                                <circle cx={x + 3} cy={95} r={2.6} fill="#fff" />
                            </motion.g>
                        </motion.g>
                    )) : (
                        <path d="M80 100 q14 -14 28 0 M132 100 q14 -14 28 0" stroke={INK} strokeWidth={4} strokeLinecap="round" fill="none" />
                    )}

                    {/* nose */}
                    <path d="M107 120 h26 q-3 11 -13 14 q-10 -3 -13 -14 z" fill="#e5677a" stroke={INK} strokeWidth={3} strokeLinejoin="round" />

                    {/* mouth */}
                    {mood === 'happy' ? (
                        <g>
                            <path d="M100 140 q20 26 40 0 z" fill="#7a2e2e" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
                            <path d="M110 148 q10 10 20 0 q-10 -4 -20 0z" fill="#f28b9b" />
                        </g>
                    ) : mood === 'oops' ? (
                        <path d="M106 150 q14 -10 28 0" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
                    ) : mood === 'think' ? (
                        <circle cx={127} cy={146} r={4.5} fill="#7a2e2e" stroke={INK} strokeWidth={2.5} />
                    ) : (
                        <g>
                            <path d="M120 134 v6 M120 140 q-9 9 -18 2 M120 140 q9 9 18 2" stroke={INK} strokeWidth={3} strokeLinecap="round" fill="none" />
                            {trick === 'tongue' && (
                                <motion.path d="M113 144 q7 14 14 0 z" fill="#f28b9b" stroke={INK} strokeWidth={2.5}
                                    initial={{ scaleY: 0 }} animate={{ scaleY: 1 }}
                                    style={{ transformBox: 'fill-box', transformOrigin: '50% 0%' }} />
                            )}
                        </g>
                    )}

                    {/* whisker dots */}
                    {[[100, 132], [93, 139], [102, 142], [140, 132], [147, 139], [138, 142]].map(([x, y]) => (
                        <circle key={`${x}-${y}`} cx={x} cy={y} r={1.9} fill={INK} />
                    ))}

                    {mood === 'oops' && (
                        <motion.path d="M184 62 q8 12 0 18 q-8 -6 0 -18z" fill="#7cc6ff" stroke={INK} strokeWidth={2}
                            initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: [0, 6, 0] }} transition={{ duration: 1.2, repeat: Infinity }} />
                    )}
                </motion.g>

                {mood === 'think' && (
                    <g>
                        {[0, 1, 2].map((i) => (
                            <motion.circle key={i} cx={196 + i * 12} cy={30 - i * 4} r={4 + i} fill={AI_GLOW}
                                animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }} />
                        ))}
                    </g>
                )}

                <Paw cx={78} side="l" pose={pose} spring={spring} />
                <Paw cx={162} side="r" pose={pose} spring={spring} />
            </svg>
        </div>
    );
};

export default Tiger;
