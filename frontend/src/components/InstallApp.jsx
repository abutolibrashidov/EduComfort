import React from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from 'antd';
import { Download } from 'lucide-react';
import { useInstallApp } from '../pwa';

/*
 * "Install the app" button: shown only while the browser can install the site
 * (Chrome / Edge / Android) or on an iPhone, where it explains how to add it to the home screen.
 * `iconOnly` is for the panel top bar; the label stays available to screen readers.
 */
export default function InstallApp({ className = '', iconOnly = false, onDone }) {
    const { t } = useTranslation();
    const { canInstall, ios, install } = useInstallApp();
    if (!canInstall) return null;

    const onClick = async () => {
        if (ios) {
            Modal.info({
                title: t('pub.pwa.iosTitle'),
                content: <ol className="pwa-ios-steps">{t('pub.pwa.iosSteps', { returnObjects: true }).map((s) => <li key={s}>{s}</li>)}</ol>,
                okText: t('pub.pwa.ok'),
                centered: true,
            });
        } else {
            await install();
        }
        onDone?.();
    };

    const label = t('pub.pwa.install');
    return (
        <button type="button" className={className} onClick={onClick} aria-label={label} title={label}>
            <Download size={iconOnly ? 18 : 16} aria-hidden="true" />
            {!iconOnly && <span>{label}</span>}
        </button>
    );
}
