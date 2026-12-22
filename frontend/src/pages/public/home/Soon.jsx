import React from 'react';
import { useTranslation } from 'react-i18next';
import { featureReady } from '../../../config/site';

/**
 * Landing copy marks unfinished features with "[soon]" or "[soon:<feature>]"; show it as a small
 * "Coming soon" badge. A "[soon:<feature>]" mark disappears once config/site.js says it is ready.
 */
export default function WithSoon({ text }) {
    const { t } = useTranslation();
    const resolved = String(text).replace(/\s*\[soon:(\w+)\]/g, (m, key) => (featureReady(key) ? '' : ' [soon]'));
    const parts = resolved.split('[soon]');
    if (parts.length === 1) return resolved;
    return parts.map((part, i) => (
        <React.Fragment key={i}>
            {part.trimEnd()}
            {i < parts.length - 1 && <span className="hm-soon">{t('pub.home.soon')}</span>}
            {i < parts.length - 1 && part !== part.trimEnd() ? ' ' : ''}
        </React.Fragment>
    ));
}
