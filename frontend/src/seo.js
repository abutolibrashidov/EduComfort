import { useEffect } from 'react';

const SITE = 'https://educomfort.uz';

const setMeta = (attr, key, value) => {
    let el = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
    }
    el.setAttribute('content', value);
};

const setCanonical = (href) => {
    let el = document.head.querySelector('link[rel="canonical"]');
    if (!el) {
        el = document.createElement('link');
        el.setAttribute('rel', 'canonical');
        document.head.appendChild(el);
    }
    el.setAttribute('href', href);
};

/*
 * Per-page search/social metadata for this single-page app: title, description, canonical URL,
 * Open Graph / Twitter text and robots. The defaults live in index.html.
 * noindex: private or empty pages (panels, 404) that search engines should skip.
 */
export function usePageMeta({ title, description, path, noindex = false }) {
    useEffect(() => {
        if (title) {
            document.title = title;
            setMeta('property', 'og:title', title);
            setMeta('name', 'twitter:title', title);
        }
        if (description) {
            setMeta('name', 'description', description);
            setMeta('property', 'og:description', description);
            setMeta('name', 'twitter:description', description);
        }
        if (path != null) {
            setCanonical(`${SITE}${path}`);
            setMeta('property', 'og:url', `${SITE}${path}`);
        }
        setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1');
    }, [title, description, path, noindex]);
}
