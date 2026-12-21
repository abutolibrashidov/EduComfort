/*
 * Facts the public site states in many places — contacts, payment providers and which features
 * are ready. Change them here and every page (home, pricing, FAQ, legal, footer) follows.
 *
 * Feature status: 'ready' or 'soon'. Copy marks a feature with "[soon:<key>]"; the "Coming soon"
 * badge shows only while that key is not 'ready' (see pages/public/home/Soon.jsx).
 */

export const CONTACT = {
    email: 'support@educomfort.uz',
    phone: '+998 95 471 34 30',
    phoneUrl: 'tel:+998954713430',
    telegram: '@abutolib_rashidov',
    telegramUrl: 'https://t.me/abutolib_rashidov',
    instagram: 'educomfort.uz',
    instagramUrl: 'https://instagram.com/educomfort.uz',
    // Working hours: not given yet, so no hours are shown anywhere
    hours: null,
};

// Online payment providers wired up in backend-node/src/services/paymentProviders.js
export const PAYMENT_PROVIDERS = ['Click', 'Uzum'];

export const FEATURES = {
    // Games, rating and achievements (student panel → O'yinlar, leaderboards)
    games: 'ready',
    // Parent Telegram bot: attendance, payment reminders, receipts
    telegramBot: 'ready',
    // Eskiz SMS needs ESKIZ_EMAIL / ESKIZ_PASSWORD on the server; production has none yet
    sms: 'soon',
    // Course marketplace is not built
    marketplace: 'soon',
};

export const featureReady = (key) => FEATURES[key] === 'ready';
