import { useCallback, useSyncExternalStore } from 'react';

/*
 * Look of the signed-in panels, chosen by each user in the header: light/dark mode, an accent colour
 * and a theme (classic, or a gradient theme that brings its own colours).
 * Saved per browser. The panel shell turns it into CSS variables; App.jsx feeds it to antd.
 */
const KEY = 'pn_appearance';

// Premium accents: main colour, hover shade, soft (light text on dark), tint (light background)
export const ACCENTS = {
    // Deep navy, almost black: the default look on first sign-in
    navy: { main: '#1E3A8A', hi: '#2B4BB0', soft: '#8FA8FF', tint: '#E8EDFB', ring: 'rgba(30, 58, 138, .16)' },
    indigo: { main: '#4F46E5', hi: '#6359F7', soft: '#8F88FF', tint: '#EEF0FF', ring: 'rgba(79, 70, 229, .14)' },
    blue: { main: '#2563EB', hi: '#3B82F6', soft: '#7FB0FF', tint: '#EAF2FF', ring: 'rgba(37, 99, 235, .14)' },
    emerald: { main: '#059669', hi: '#10B981', soft: '#5EE0B0', tint: '#E6F8F1', ring: 'rgba(5, 150, 105, .14)' },
    amber: { main: '#D97706', hi: '#F59E0B', soft: '#FCC46A', tint: '#FFF4E0', ring: 'rgba(217, 119, 6, .16)' },
    rose: { main: '#E11D48', hi: '#F43F5E', soft: '#FF8DA4', tint: '#FFE9EE', ring: 'rgba(225, 29, 72, .14)' },
    violet: { main: '#7C3AED', hi: '#8B5CF6', soft: '#C2A3FF', tint: '#F3ECFF', ring: 'rgba(124, 58, 237, .14)' },
};
export const ACCENT_IDS = Object.keys(ACCENTS);

// Gradient themes: plain white / black surfaces, their own accent and a gradient for buttons and highlights.
// `swatch` is how the theme looks in the picker; `*Dark` variants apply in dark mode, `ink` is text on the gradient.
export const THEMES = {
    classic: null,
    sunset: {
        colors: { main: '#F97316', hi: '#FB923C', soft: '#FDBA74', tint: '#FFF1E6', ring: 'rgba(249, 115, 22, .18)', neutral: true },
        gradient: 'linear-gradient(135deg, #FFA53C 0%, #FF6A1F 55%, #F2412E 100%)',
        ink: '#FFFFFF',
        swatch: 'linear-gradient(90deg, #0A0A0A 50%, #FF6A1F 50%)',
    },
    mono: {
        colors: { main: '#18181B', hi: '#3F3F46', soft: '#A1A1AA', tint: '#F1F1F3', ring: 'rgba(24, 24, 27, .16)', neutral: true },
        colorsDark: { main: '#F4F4F5', hi: '#FFFFFF', soft: '#D4D4D8', tint: '#27272A', ring: 'rgba(255, 255, 255, .2)', neutral: true },
        gradient: 'linear-gradient(135deg, #52525B 0%, #27272A 50%, #000000 100%)',
        gradientDark: 'linear-gradient(135deg, #FFFFFF 0%, #E4E4E7 55%, #A1A1AA 100%)',
        ink: '#FFFFFF',
        inkDark: '#000000',
        swatch: 'linear-gradient(90deg, #FFFFFF 50%, #0A0A0A 50%)',
    },
};
export const THEME_IDS = Object.keys(THEMES);

const DEFAULT = { mode: 'light', accent: 'navy', theme: 'classic' };
const listeners = new Set();

// Each signed-in account keeps its own look: an admin's dark navy panel must not repaint a teacher's
// or student's panel opened later in the same browser.
const storageKey = () => {
    try {
        const user = JSON.parse(localStorage.getItem('sp_user') || 'null');
        return user?.id ? `${KEY}:${user.id}` : KEY;
    } catch { return KEY; }
};

const read = (key) => {
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        return {
            mode: saved?.mode === 'dark' ? 'dark' : 'light',
            accent: ACCENTS[saved?.accent] ? saved.accent : DEFAULT.accent,
            theme: THEMES[saved?.theme] ? saved.theme : DEFAULT.theme,
        };
    } catch { return DEFAULT; }
};

let currentKey = null;
let current = DEFAULT;

// Re-reads when a different account signs in, so the snapshot always belongs to the current user
const snapshot = () => {
    if (typeof window === 'undefined') return DEFAULT;
    const key = storageKey();
    if (key !== currentKey) {
        currentKey = key;
        current = read(key);
    }
    return current;
};

const update = (patch) => {
    current = { ...snapshot(), ...patch };
    try { localStorage.setItem(currentKey, JSON.stringify(current)); } catch { /* storage unavailable */ }
    listeners.forEach((l) => l());
};

const subscribe = (cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
};

export const usePanelAppearance = () => {
    const value = useSyncExternalStore(subscribe, snapshot, () => DEFAULT);
    const setMode = useCallback((mode) => update({ mode }), []);
    const setAccent = useCallback((accent) => update({ accent }), []);
    const setTheme = useCallback((theme) => update({ theme }), []);
    const themed = THEMES[value.theme];
    const isDark = value.mode === 'dark';
    return {
        ...value,
        colors: (isDark && themed?.colorsDark) || themed?.colors || ACCENTS[value.accent],
        gradient: (isDark && themed?.gradientDark) || themed?.gradient || null,
        gradientInk: (isDark && themed?.inkDark) || themed?.ink || null,
        isDark,
        setMode, setAccent, setTheme,
    };
};

// Blends two #RRGGBB colours: t = 0 gives `a`, 1 gives `b`
const mix = (a, b, t) => {
    const p = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
    return `#${[0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
};

/*
 * Backgrounds carry a little of the accent, so a blue panel feels blue and a red one warm —
 * gently in light mode, a bit more in dark mode where neutral greys look flat.
 */
// Neutral themes (colors.neutral) keep true white and black surfaces, untouched by the accent
export const panelSurfaces = (colors, isDark) => (colors.neutral ? (isDark ? {
    bg: '#050505',
    surface: '#111111',
    surface2: '#171717',
    elevated: '#1A1A1A',
    side: '#000000',
    side2: '#0C0C0C',
} : {
    bg: '#F6F6F6',
    surface: '#FFFFFF',
    surface2: '#FAFAFA',
    elevated: '#FFFFFF',
    side: '#000000',
    side2: '#111111',
}) : isDark ? {
    bg: mix('#0A0B11', colors.main, 0.07),
    surface: mix('#12131B', colors.main, 0.08),
    surface2: mix('#181A24', colors.main, 0.10),
    elevated: mix('#1C1E2A', colors.main, 0.10),
    side: mix('#07080D', colors.main, 0.10),
    side2: mix('#0B0C14', colors.main, 0.18),
} : {
    bg: mix('#F6F6F9', colors.main, 0.045),
    surface: '#FFFFFF',
    surface2: mix('#FAFAFC', colors.main, 0.03),
    elevated: '#FFFFFF',
    side: mix('#0A0B14', colors.main, 0.06),
    side2: mix('#0E1020', colors.main, 0.14),
});

// Relative luminance (WCAG) of a #RRGGBB colour, 0 (black) … 1 (white)
const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/*
 * Dark panels: an accent like navy is nearly invisible as text or as a button on the near-black surfaces
 * (blue on dark blue). It is lifted toward white just enough to read there, while white text on it
 * (buttons, your own chat bubbles) keeps good contrast. Accents that are already light enough stay as they are.
 */
export const darkSafe = (hex, target = 0.18) => {
    if (luminance(hex) >= target) return hex;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 18; i++) {
        const t = (lo + hi) / 2;
        if (luminance(mix(hex, '#FFFFFF', t)) < target) lo = t; else hi = t;
    }
    return mix(hex, '#FFFFFF', hi);
};

// Accent colours as used on screen: the light-mode values, or their readable dark-mode versions
export const accentFor = (colors, isDark) => (isDark
    ? { ...colors, main: darkSafe(colors.main), hi: darkSafe(colors.hi, 0.24) }
    : colors);

// CSS variables for the panel root (panel.css reads --pn-* everywhere; the legacy layer reads --edu-*)
export const accentVars = (colors, isDark) => {
    const s = panelSurfaces(colors, isDark);
    const shown = accentFor(colors, isDark);
    return {
        '--pn-indigo': shown.main,
        '--pn-indigo-hi': shown.hi,
        '--pn-indigo-soft': colors.soft,
        '--pn-indigo-tint': isDark ? colors.ring.replace(/[\d.]+\)$/, '.18)') : colors.tint,
        '--pn-ring': colors.ring,
        '--pn-bg': s.bg,
        '--pn-surface': s.surface,
        '--pn-surface-2': s.surface2,
        '--pn-side': s.side,
        '--pn-side-2': s.side2,
        '--edu-canvas': s.bg,
        '--edu-surface': s.surface,
        '--edu-soft': s.surface2,
    };
};
