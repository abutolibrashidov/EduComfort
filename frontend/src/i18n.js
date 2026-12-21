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
import { uzUi } from "./locales/ui/uz";
import { uzCyrlUi } from "./locales/ui/uzCyrl";
import { ruUi } from "./locales/ui/ru";
import { enUi } from "./locales/ui/en";
import { gamesEn, gamesRu, gamesUz, gamesUzCyrl } from "./locales/games";
import { classicize } from "./locales/uzLatn";
import { PAYMENT_PROVIDERS } from "./config/site";

// Every language switcher in the app reads this list.
// "uz-Latn" is the familiar Latin alphabet (o', g', sh, ch), "uz" the 2026 Latin alphabet
// (Ö, Ğ, Ş, Ç) and "uz-Cyrl" Uzbek Cyrillic.
export const LANGUAGES = [
    { code: "uz-Latn", label: "O'zbekcha", short: "UZ", flag: "uz", intl: "uz-Latn-UZ" },
    { code: "uz", label: "Özbekça (2026)", short: "ÖZ", flag: "uz", intl: "uz-UZ" },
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
        translation: { ...en, ...enUi, ...gamesEn, pub: enPub }
    },
    uz: {
        translation: { ...uz, ...uzUi, ...gamesUz, pub: uzPub }
    },
    "uz-Latn": {
        translation: classicize({ ...uz, ...uzUi, ...gamesUz, pub: uzPub })
    },
    "uz-Cyrl": {
        translation: { ...uzCyrl, ...uzCyrlUi, ...gamesUzCyrl, pub: uzCyrlPub }
    },
    ru: {
        translation: { ...ru, ...ruUi, ...gamesRu, pub: ruPub }
    }
};

const readStored = () => {
    try { return localStorage.getItem('language'); } catch { return null; }
};

i18n
    .use(initReactI18next)
    .init({
        resources,
        lng: readStored() || "uz-Latn", // Load from localStorage or default to classic Latin Uzbek
        // A key missing in Cyrillic falls back to Latin Uzbek, then English.
        // Page strings (ui.*) without an English version yet show in Uzbek.
        fallbackLng: { "uz-Cyrl": ["uz", "en"], en: ["uz-Latn"], default: ["en", "uz-Latn"] },
        supportedLngs: LANGUAGES.map((l) => l.code),
        interpolation: {
            escapeValue: false,
            // Shared facts from config/site.js, usable as {{payments}} in any string
            defaultVariables: { payments: PAYMENT_PROVIDERS.join(", ") },
        }
    });

// Keep <html lang> in sync for screen readers and hyphenation
const syncHtmlLang = (lng) => { document.documentElement.lang = lng; };
syncHtmlLang(i18n.language);
i18n.on("languageChanged", syncHtmlLang);

export default i18n;
