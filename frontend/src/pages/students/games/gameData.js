// Shared constants of the games pages
export const SUBJECTS = ['mix', 'math', 'en', 'geo', 'chem', 'bio', 'phys', 'history', 'it'];

export const SUBJECT_COLORS = {
    math: ['#FFEDD5', '#C2410C'], en: ['#DBEAFE', '#1D4ED8'], geo: ['#DCFCE7', '#15803D'], chem: ['#FFEDD5', '#9A3412'],
    bio: ['#FCE7F3', '#9D174D'], phys: ['#E0E7FF', '#3730A3'], history: ['#FEF3C7', '#92400E'], it: ['#CCFBF1', '#0F766E'], mix: ['#EEEAFE', '#4329B8'],
};

// Solo games: colours and the XP shown on the card (icons: GameIcon in gameKit)
export const GAME_META = {
    quiz: { bg: '#F3E8FF', fg: '#7E22CE', xp: 30 },
    'math-race': { bg: '#FFEDD5', fg: '#C2410C', xp: 25 },
    'word-match': { bg: '#DBEAFE', fg: '#1D4ED8', xp: 30 },
    spelling: { bg: '#CCFBF1', fg: '#0F766E', xp: 25 },
};
export const GAME_KEYS = Object.keys(GAME_META);

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
