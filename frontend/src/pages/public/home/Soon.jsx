import React from 'react';
import { useTranslation } from 'react-i18next';

/** Landing copy marks unfinished features with "[soon]"; show it as a small "Coming soon" badge. */
export default function WithSoon({ text }) {
    const { t } = useTranslation();
    const parts = String(text).split('[soon]');
    if (parts.length === 1) return text;
    return parts.map((part, i) => (
        <React.Fragment key={i}>
            {part.trimEnd()}
            {i < parts.length - 1 && <span className="hm-soon">{t('pub.home.soon')}</span>}
            {i < parts.length - 1 && part !== part.trimEnd() ? ' ' : ''}
        </React.Fragment>
    ));
}
