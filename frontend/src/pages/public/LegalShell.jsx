import React, { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import PublicRoot from '../../components/public/PublicRoot';
import HomeNav from './home/HomeNav';
import { HomeFooter } from './home/HomeClosing';
import '../../styles/home.css';

/* Privacy policy / terms: the landing page's header, footer and dark palette around the legal text. */
const LegalShell = ({ children }) => {
    const { t } = useTranslation();
    return (
        <PublicRoot className="hm hm-legal" data-theme="dark">
            <a href="#main" className="hm-skip">{t('pub.common.skip')}</a>
            <HomeNav />
            <main id="main" tabIndex={-1}>
                <Suspense fallback={<div style={{ minHeight: '60vh' }} />}>{children}</Suspense>
            </main>
            <HomeFooter />
        </PublicRoot>
    );
};

export default LegalShell;
