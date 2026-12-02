import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import PublicRoot from '../../components/public/PublicRoot';
import { scrollToId } from '../../components/public/hooks';
import HomeNav from './home/HomeNav';
import HomeHero from './home/HomeHero';
import { AiSection, Features, HowItWorks, Panels, Solutions } from './home/HomeSections';
import HomePricing from './home/HomePricing';
import { Faq, FinalCta, HomeFooter } from './home/HomeClosing';
import { usePageMeta } from '../../seo';
import '../../styles/home.css';

const LandingPage = () => {
    const { t, i18n } = useTranslation();
    const location = useLocation();

    // Arriving from another page via "/#section" — scroll once the sections have rendered.
    useEffect(() => {
        if (!location.hash) return undefined;
        const id = setTimeout(() => scrollToId(location.hash.slice(1)), 80);
        return () => clearTimeout(id);
    }, [location.hash]);

    usePageMeta({ title: t('pub.home.meta.title'), description: t('pub.home.meta.description'), path: '/' });

    // FAQ as structured data, in the current language, so search results can show the answers
    useEffect(() => {
        const items = t('pub.home.faq.items', { returnObjects: true });
        if (!Array.isArray(items)) return undefined;
        const el = document.createElement('script');
        el.type = 'application/ld+json';
        el.textContent = JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            inLanguage: i18n.language,
            mainEntity: items.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
        });
        document.head.appendChild(el);
        return () => el.remove();
    }, [t, i18n.language]);

    return (
        <PublicRoot className="hm" data-theme="dark">
            <a href="#main" className="hm-skip">{t('pub.common.skip')}</a>
            <HomeNav />
            <main id="main" tabIndex={-1}>
                <HomeHero />
                <Features />
                <AiSection />
                <Panels />
                <Solutions />
                <HowItWorks />
                <HomePricing />
                <Faq />
                <FinalCta />
            </main>
            <HomeFooter />
        </PublicRoot>
    );
};

export default LandingPage;
