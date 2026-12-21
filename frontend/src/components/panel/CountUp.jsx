import React, { useEffect, useRef, useState } from 'react';
import { Statistic } from 'antd';

/*
 * Numbers that count up from zero when they scroll into view (money, totals, counts).
 * Works on plain numbers and on already formatted strings such as "1 250 000 so'm",
 * "12 / 20" or "85%": every number in the text counts up, the rest stays as is.
 */

const DURATION = 900;
// A number with optional thousands groups ("1 250 000", "1,250,000") and decimals ("12.50")
const NUMBER = /\d{1,3}(?:([ \u00a0\u202f,])\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;
// Dates and times are not amounts, and neither is text that only contains a number ("Maktab 21")
const NOT_AMOUNT = /\d[:/.-]\d{1,2}[/.-]\d|\d:\d\d|^[^\d]*\p{L}[^\d]*\d/u;

const reducedMotion = () =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const parse = (text) => {
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(NUMBER)) {
        if (m.index > last) parts.push(text.slice(last, m.index));
        const raw = m[0];
        const sep = m[1] || null;
        const plain = sep ? raw.split(sep).join('') : raw;
        parts.push({ value: Number(plain), decimals: (plain.split('.')[1] || '').length, sep });
        last = m.index + raw.length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
};

const format = (n, decimals, sep) => {
    const [int, frac] = n.toFixed(decimals).split('.');
    const grouped = sep ? int.replace(/\B(?=(\d{3})+(?!\d))/g, sep) : int;
    return frac ? `${grouped}.${frac}` : grouped;
};

// Starts counting once the element is on screen; 0 → 1 progress with an ease-out
// A new value starts again from zero (progress is kept per value)
const useProgress = (ref, key) => {
    const [state, setState] = useState({ key: null, progress: 0 });

    useEffect(() => {
        if (key == null || reducedMotion()) return undefined;
        let frame;
        const run = () => {
            const start = performance.now();
            const tick = (now) => {
                const t = Math.min(1, (now - start) / DURATION);
                setState({ key, progress: 1 - (1 - t) ** 3 });
                if (t < 1) frame = requestAnimationFrame(tick);
            };
            frame = requestAnimationFrame(tick);
        };
        const el = ref.current;
        if (!el || typeof IntersectionObserver === 'undefined') { run(); return () => cancelAnimationFrame(frame); }
        const io = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) { io.disconnect(); run(); }
        });
        io.observe(el);
        return () => { io.disconnect(); cancelAnimationFrame(frame); };
    }, [ref, key]);

    if (reducedMotion()) return 1;
    return state.key === key ? state.progress : 0;
};

export const CountUp = ({ value }) => {
    const ref = useRef(null);
    const animate = (typeof value === 'number' && Number.isFinite(value))
        || (typeof value === 'string' && /\d/.test(value) && !NOT_AMOUNT.test(value));
    const text = typeof value === 'number'
        ? format(value, Math.min((String(value).split('.')[1] || '').length, 2), '\u00a0')
        : String(value ?? '');
    const progress = useProgress(ref, animate ? text : null);

    if (!animate) return value ?? null;
    const parts = parse(text);
    return (
        <span ref={ref} style={{ fontVariantNumeric: 'tabular-nums' }}>
            {parts.map((p) => (typeof p === 'string' ? p : format(p.value * progress, p.decimals, p.sep))).join('')}
        </span>
    );
};

// antd Statistic whose value counts up; `precision` and `groupSeparator` still apply
export const AnimatedStatistic = ({ formatter, precision, groupSeparator = ',', ...props }) => (
    <Statistic
        {...props}
        formatter={formatter || ((v) => {
            if (v == null || v === '') return v;
            const n = typeof v === 'string' ? Number(v) : v;
            if (typeof n !== 'number' || !Number.isFinite(n)) return <CountUp value={v} />;
            const decimals = precision ?? Math.min((String(n).split('.')[1] || '').length, 2);
            const [int, frac] = n.toFixed(decimals).split('.');
            const text = int.replace(/\B(?=(\d{3})+(?!\d))/g, groupSeparator) + (frac ? `.${frac}` : '');
            return <CountUp value={text} />;
        })}
    />
);

export default CountUp;
