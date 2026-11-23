import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./locales/en";
import { uz } from "./locales/uz";
import { uzCyrl } from "./locales/uzCyrl";
import { ru } from "./locales/ru";
import { uzPub } from "./locales/public/uz";
import { uzCyrlPub } from "./locales/public/uzCyrl";
import { ruPub } from "./locales/public/ru";
import { enPub } from "./locales/public/en";

// Every language switcher in the app reads this list.
// "uz" is the 2026 Latin alphabet (Ö, Ğ, Ş, Ç); "uz-Cyrl" is Uzbek Cyrillic.
export const LANGUAGES = [
    { code: "uz", label: "Özbekça", short: "UZ", flag: "uz", intl: "uz-UZ" },
    { code: "uz-Cyrl", label: "Ўзбекча", short: "ЎЗ", flag: "uz", intl: "uz-Cyrl-UZ" },
    { code: "ru", label: "Русский", short: "RU", flag: "ru", intl: "ru-RU" },
    { code: "en", label: "English", short: "EN", flag: "en", intl: "en-US" },
];

export const findLanguage = (code) =>
    LANGUAGES.find((l) => l.code === code) ||
    LANGUAGES.find((l) => code?.startsWith(l.code)) ||
    LANGUAGES[0];

// Locale for Intl number/date formatting in the current language.
export const intlLocale = (code) => findLanguage(code).intl;

const resources = {
    en: {
        translation: { ...en, pub: enPub }
    },
    uz: {
        translation: { ...uz, pub: uzPub }
    },
    "uz-Cyrl": {
        translation: { ...uzCyrl, pub: uzCyrlPub }
    },
    ru: {
        translation: { ...ru, pub: ruPub }
    }
};

const readStored = () => {
    try { return localStorage.getItem('language'); } catch { return null; }
};

i18n
    .use(initReactI18next)
    .init({
        resources,
        lng: readStored() || "uz", // Load from localStorage or default to uz
        // A key missing in Cyrillic falls back to Latin Uzbek, then English
        fallbackLng: { "uz-Cyrl": ["uz", "en"], default: ["en"] },
        supportedLngs: LANGUAGES.map((l) => l.code),
        interpolation: {
            escapeValue: false
        }
    });

// Keep <html lang> in sync for screen readers and hyphenation
const syncHtmlLang = (lng) => { document.documentElement.lang = lng; };
syncHtmlLang(i18n.language);
i18n.on("languageChanged", syncHtmlLang);

export default i18n;
