import React, { useEffect, useRef } from 'react';
import '../../styles/mascot.css';

/*
 * Edu, the AI helper on the sign-in page. Floats, blinks, follows the pointer and reacts to the form:
 *   hello  waves                 watch  looks at the form as you type (look: 0..1)
 *   shy    hands over the eyes    peek   password shown, eyes wide
 *   think  request in flight      oops   wrong login, shakes its head
 *   happy  signed in, jumps       idle   gentle sway
 * Pure SVG + CSS (styles/mascot.css, .ab-*); the eyes are moved through --ex / --ey.
 */
const MOUTHS = {
    smile: 'M106 136 q14 12 28 0',
    open: 'M110 134 q10 14 20 0 q-10 4 -20 0',
    flat: 'M108 138 h24',
    frown: 'M107 141 q13 -10 26 0',
    o: 'M114 137 a6 6 0 1 0 12 0 a6 6 0 1 0 -12 0',
};
const MOUTH_FOR = { hello: 'open', idle: 'smile', watch: 'smile', shy: 'flat', peek: 'o', think: 'flat', oops: 'frown', happy: 'open' };

export default function AiBuddy({ mood = 'idle', look = 0 }) {
    const ref = useRef(null);

    // Eyes follow the pointer while Edu is free to look around
    useEffect(() => {
        const el = ref.current;
        if (!el) return undefined;
        if (mood === 'watch') {
            el.style.setProperty('--ex', String(-1 + look * 0.7));
            el.style.setProperty('--ey', '0.55');
            return undefined;
        }
        if (mood === 'think') {
            el.style.setProperty('--ex', '0.3');
            el.style.setProperty('--ey', '-0.8');
            return undefined;
        }
        if (mood !== 'idle' && mood !== 'hello' && mood !== 'happy') {
            el.style.setProperty('--ex', '0');
            el.style.setProperty('--ey', '0');
            return undefined;
        }
        let frame = 0;
        const onMove = (e) => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const r = el.getBoundingClientRect();
                const dx = e.clientX - (r.left + r.width / 2);
                const dy = e.clientY - (r.top + r.height * 0.4);
                const clamp = (v) => Math.max(-1, Math.min(1, v));
                el.style.setProperty('--ex', String(clamp(dx / 420)));
                el.style.setProperty('--ey', String(clamp(dy / 320)));
            });
        };
        window.addEventListener('pointermove', onMove);
        return () => { cancelAnimationFrame(frame); window.removeEventListener('pointermove', onMove); };
    }, [mood, look]);

    return (
        <div ref={ref} className={`ab ab--${mood}`} aria-hidden="true">
            <svg viewBox="0 0 240 300" className="ab-svg">
                <defs>
                    <radialGradient id="ab-glow" cx="50%" cy="50%" r="50%">
                        <stop offset="0" stopColor="#8F88FF" stopOpacity=".55" />
                        <stop offset="1" stopColor="#8F88FF" stopOpacity="0" />
                    </radialGradient>
                    <linearGradient id="ab-shell" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#FFFFFF" />
                        <stop offset="1" stopColor="#E4E6F5" />
                    </linearGradient>
                    <linearGradient id="ab-screen" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#23285A" />
                        <stop offset="1" stopColor="#12152E" />
                    </linearGradient>
                </defs>

                {/* halo, orbit and sparkles behind */}
                <circle className="ab-halo" cx="120" cy="140" r="118" fill="url(#ab-glow)" />
                <g className="ab-orbit">
                    <ellipse cx="120" cy="150" rx="112" ry="34" fill="none" stroke="#8F88FF" strokeOpacity=".45" strokeWidth="1.5" strokeDasharray="4 8" />
                    <circle cx="232" cy="150" r="4.5" fill="#F5A524" />
                </g>
                <g className="ab-sparks" fill="#FFD48A">
                    <path className="ab-spark" d="M28 70 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3z" />
                    <path className="ab-spark" d="M210 52 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z" />
                    <path className="ab-spark" d="M206 236 l2.5 6 6 2.5 -6 2.5 -2.5 6 -2.5 -6 -6 -2.5 6 -2.5z" />
                </g>

                <ellipse className="ab-shadow" cx="120" cy="286" rx="52" ry="8" fill="#05060F" opacity=".35" />

                <g className="ab-body">
                    {/* antenna */}
                    <line x1="120" y1="62" x2="120" y2="40" stroke="#C9CBE0" strokeWidth="5" strokeLinecap="round" />
                    <circle className="ab-bulb" cx="120" cy="33" r="8" fill="#F5A524" />

                    {/* torso */}
                    <rect x="106" y="166" width="28" height="12" rx="4" fill="#C9CBE0" />
                    <rect x="76" y="174" width="88" height="78" rx="30" fill="url(#ab-shell)" stroke="#D5D8EC" strokeWidth="2" />
                    <circle className="ab-core" cx="120" cy="210" r="16" fill="#4F46E5" />
                    <text x="120" y="215" textAnchor="middle" fontSize="13" fontWeight="800" fill="#FFFFFF" fontFamily="Manrope, system-ui, sans-serif">AI</text>

                    {/* head */}
                    <g className="ab-head">
                        <rect x="36" y="98" width="16" height="38" rx="8" fill="#4F46E5" />
                        <rect x="188" y="98" width="16" height="38" rx="8" fill="#4F46E5" />
                        <rect x="48" y="58" width="144" height="112" rx="48" fill="url(#ab-shell)" stroke="#D5D8EC" strokeWidth="2" />
                        <rect x="64" y="76" width="112" height="76" rx="32" fill="url(#ab-screen)" />
                        <g className="ab-eyes">
                            <rect className="ab-eye" x="90" y="96" width="16" height="24" rx="8" fill="#F5A524" />
                            <rect className="ab-eye" x="134" y="96" width="16" height="24" rx="8" fill="#F5A524" />
                            <circle cx="101" cy="101" r="2.6" fill="#FFFFFF" />
                            <circle cx="145" cy="101" r="2.6" fill="#FFFFFF" />
                        </g>
                        <path className="ab-mouth" d={MOUTHS[MOUTH_FOR[mood] || 'smile']} stroke="#F5A524" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                        <ellipse cx="80" cy="142" rx="7" ry="4" fill="#FF9FB5" opacity=".55" />
                        <ellipse cx="160" cy="142" rx="7" ry="4" fill="#FF9FB5" opacity=".55" />
                    </g>

                    {/* arms (drawn last so the hands can cover the eyes) */}
                    <g className="ab-arm ab-arm--l">
                        <rect x="70" y="184" width="20" height="50" rx="10" fill="url(#ab-shell)" stroke="#D5D8EC" strokeWidth="2" />
                        <circle cx="80" cy="240" r="13" fill="#4F46E5" />
                    </g>
                    <g className="ab-arm ab-arm--r">
                        <rect x="150" y="184" width="20" height="50" rx="10" fill="url(#ab-shell)" stroke="#D5D8EC" strokeWidth="2" />
                        <circle cx="160" cy="240" r="13" fill="#4F46E5" />
                    </g>
                </g>
            </svg>
        </div>
    );
}
