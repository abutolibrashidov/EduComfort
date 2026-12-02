import React from 'react';

// Edu, the helper robot: graduation cap, amber eyes that blink (eye class is animated by the page CSS)
const EduBot = ({ size = 140, eyeClass = 'edubot-eye' }) => (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 2 L52 9.5 L32 17 L12 9.5 Z" fill="#4338CA" />
        <path d="M47 11 v8" stroke="#F5A524" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="47" cy="20.5" r="2.2" fill="#F5A524" />
        <rect x="4" y="30" width="7" height="14" rx="3.5" fill="#4338CA" />
        <rect x="53" y="30" width="7" height="14" rx="3.5" fill="#4338CA" />
        <rect x="9" y="13" width="46" height="44" rx="19" fill="#FFFFFF" stroke="#E2E3EC" strokeWidth="1.5" />
        <rect x="15" y="22" width="34" height="23" rx="11.5" fill="#1B1E3D" />
        <rect className={eyeClass} x="21.5" y="27.5" width="6.5" height="9.5" rx="3.25" fill="#F5A524" />
        <rect className={eyeClass} x="36" y="27.5" width="6.5" height="9.5" rx="3.25" fill="#F5A524" />
        <circle cx="26.3" cy="29.6" r="1.2" fill="#FFFFFF" />
        <circle cx="40.8" cy="29.6" r="1.2" fill="#FFFFFF" />
        <path d="M28.5 40 q3.5 2.6 7 0" stroke="#F5A524" strokeWidth="2" fill="none" strokeLinecap="round" />
        <ellipse cx="18" cy="50" rx="3" ry="2" fill="#FCD9C7" />
        <ellipse cx="46" cy="50" rx="3" ry="2" fill="#FCD9C7" />
    </svg>
);

export default EduBot;
