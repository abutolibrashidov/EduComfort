import { useEffect, useState } from 'react';

/*
 * "Install as an app": registers the service worker (public/sw.js) and keeps Chrome's install prompt.
 * Chrome fires `beforeinstallprompt` once, early, often before any React component has mounted,
 * so the event is caught here at module load and handed to the InstallApp buttons later.
 * Safari on iPhone has no prompt: the button there explains "Share → Add to Home Screen" instead.
 */
let deferred = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

const standalone = () => {
    try {
        return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    } catch { return false; }
};
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function initPwa() {
    if (typeof window === 'undefined') return;
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; notify(); });
    window.addEventListener('appinstalled', () => { deferred = null; notify(); });
    if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/sw.js').catch(() => { /* the site works without it */ });
        });
    }
}

/** { canInstall, ios, install } — canInstall is false once the app runs installed. */
export function useInstallApp() {
    const [, rerender] = useState(0);
    useEffect(() => {
        const fn = () => rerender((n) => n + 1);
        listeners.add(fn);
        return () => listeners.delete(fn);
    }, []);
    const ios = !standalone() && isIos();
    return {
        canInstall: !standalone() && (!!deferred || ios),
        ios,
        install: async () => {
            if (!deferred) return false;
            const prompt = deferred;
            deferred = null;
            notify();
            await prompt.prompt();
            const { outcome } = await prompt.userChoice;
            return outcome === 'accepted';
        },
    };
}
