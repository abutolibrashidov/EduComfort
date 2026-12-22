import React from 'react';

/* Brand marks that lucide no longer ships. All 24×24, currentColor unless the brand requires its own colours. */

export const TelegramIcon = ({ size = 20 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M21.94 4.3c.27-1.18-.47-1.66-1.27-1.37L2.9 9.78c-1.16.46-1.15 1.11-.2 1.4l4.56 1.42 1.75 5.37c.21.58.1.81.71.81.47 0 .68-.21.94-.47l2.24-2.18 4.66 3.44c.86.47 1.48.23 1.69-.8L21.94 4.3zM8.3 12.35l9.6-6.05c.48-.29.92-.13.56.19l-8.22 7.42-.32 3.41-1.62-4.97z" />
    </svg>
);

export const InstagramIcon = ({ size = 20 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
    </svg>
);

/* App icons in their own brand colours (footer and contact chips) */
export const TelegramAppIcon = ({ size = 24 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <defs><linearGradient id="tg-app" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#37BBFE" /><stop offset="1" stopColor="#007DBB" /></linearGradient></defs>
        <circle cx="12" cy="12" r="12" fill="url(#tg-app)" />
        <path fill="#FFFFFF" d="M5.4 11.8c3.5-1.5 5.8-2.5 7-3 3.3-1.4 4-1.6 4.4-1.6.1 0 .3 0 .5.2.1.1.2.3.2.4v.6c-.2 1.9-1 6.6-1.4 8.7-.2.9-.5 1.2-.8 1.3-.7.1-1.2-.5-1.9-.9l-2.6-1.8c-1.2-.8-.4-1.2.3-1.9l3.1-3c.1-.2.2-.4-.1-.3-.1 0-2.2 1.4-6.2 4.1-.6.4-1.1.6-1.6.6-.5 0-1.5-.3-2.2-.5-.9-.3-1.6-.4-1.5-.9 0-.3.4-.5 1.1-.8z" />
    </svg>
);

export const InstagramAppIcon = ({ size = 24 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <defs><radialGradient id="ig-app" cx="0.3" cy="1.07" r="1.2"><stop offset="0" stopColor="#FDDB72" /><stop offset=".1" stopColor="#FDC250" /><stop offset=".5" stopColor="#E1306C" /><stop offset="1" stopColor="#6A3EE0" /></radialGradient></defs>
        <rect width="24" height="24" rx="6.5" fill="url(#ig-app)" />
        <rect x="5.5" y="5.5" width="13" height="13" rx="4" fill="none" stroke="#FFFFFF" strokeWidth="1.7" />
        <circle cx="12" cy="12" r="3.1" fill="none" stroke="#FFFFFF" strokeWidth="1.7" />
        <circle cx="16.1" cy="7.9" r="1" fill="#FFFFFF" />
    </svg>
);

export const PhoneAppIcon = ({ size = 24 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <defs><linearGradient id="ph-app" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5EF27A" /><stop offset="1" stopColor="#1DB23C" /></linearGradient></defs>
        <rect width="24" height="24" rx="6.5" fill="url(#ph-app)" />
        <path fill="#FFFFFF" d="M9.1 6.2c-.3-.6-.7-.6-1.1-.6h-.8c-.3 0-.7.1-1 .5-.4.4-1.3 1.3-1.3 3.1s1.4 3.6 1.5 3.8c.2.3 2.6 4.2 6.4 5.7 3.2 1.3 3.8 1 4.5.9.7-.1 2.2-.9 2.5-1.8.3-.9.3-1.6.2-1.8-.1-.2-.3-.3-.7-.4l-2.4-1.2c-.3-.1-.6-.2-.8.2l-1.1 1.4c-.2.2-.4.3-.8.1-.4-.2-1.5-.6-2.9-1.8-1.1-1-1.8-2.1-2-2.5-.2-.4 0-.6.2-.8l.6-.7c.2-.2.3-.4.4-.6.1-.2.1-.5 0-.7L9.1 6.2z" />
    </svg>
);

export const MailAppIcon = ({ size = 24 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <defs><linearGradient id="ml-app" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8F88FF" /><stop offset="1" stopColor="#4F46E5" /></linearGradient></defs>
        <rect width="24" height="24" rx="6.5" fill="url(#ml-app)" />
        <rect x="5" y="7" width="14" height="10" rx="2" fill="none" stroke="#FFFFFF" strokeWidth="1.7" />
        <path d="m5.8 8 6.2 4.6L18.2 8" fill="none" stroke="#FFFFFF" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

export const YoutubeIcon = ({ size = 20 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2.5 17a24.1 24.1 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.6 49.6 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.1 24.1 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.6 49.6 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
        <path d="m10 15 5-3-5-3z" />
    </svg>
);

export const GoogleIcon = ({ size = 20 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
        <path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.07H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.93l3.66-2.84z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.6 10.6 0 0 0 12 1 11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
);

/* Small rounded flags (emoji flags don't render on Windows). */
export const Flag = ({ code, size = 18 }) => {
    const h = Math.round(size * 0.72);
    const common = { width: size, height: h, viewBox: '0 0 30 20', 'aria-hidden': true, className: 'ui-flag' };
    if (code === 'uz') {
        return (
            <svg {...common}>
                <rect width="30" height="20" fill="#fff" />
                <rect width="30" height="6.4" fill="#0099b5" />
                <rect y="13.6" width="30" height="6.4" fill="#1eb53a" />
                <rect y="6.4" width="30" height="0.7" fill="#ce1126" />
                <rect y="12.9" width="30" height="0.7" fill="#ce1126" />
                <circle cx="5" cy="3.2" r="2.1" fill="#fff" />
                <circle cx="5.8" cy="3.2" r="2.1" fill="#0099b5" />
            </svg>
        );
    }
    if (code === 'ru') {
        return (
            <svg {...common}>
                <rect width="30" height="6.67" fill="#fff" />
                <rect y="6.67" width="30" height="6.67" fill="#0039a6" />
                <rect y="13.33" width="30" height="6.67" fill="#d52b1e" />
            </svg>
        );
    }
    return (
        <svg {...common}>
            <rect width="30" height="20" fill="#012169" />
            <path d="M0 0l30 20M30 0L0 20" stroke="#fff" strokeWidth="4" />
            <path d="M0 0l30 20M30 0L0 20" stroke="#c8102e" strokeWidth="1.6" />
            <path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="6" />
            <path d="M15 0v20M0 10h30" stroke="#c8102e" strokeWidth="3.4" />
        </svg>
    );
};
