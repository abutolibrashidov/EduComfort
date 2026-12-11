import i18n, { findLanguage, intlLocale } from '../i18n';

/** "14:00:00" / "14:00" / Date / dayjs → "14:00". Empty input gives "". */
export function formatTime(value) {
  if (!value) return '';
  if (typeof value === 'object' && typeof value.format === 'function') return value.format('HH:mm');
  if (value instanceof Date) return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
  const m = String(value).match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : String(value);
}

/** "14:00–15:30", or just "14:00" when there is no end time. */
export function formatTimeRange(start, end) {
  const s = formatTime(start);
  const e = formatTime(end);
  if (!s) return e;
  return e ? `${s}–${e}` : s;
}

const DAY_KEYS = { Mon: 'du', Tue: 'se', Wed: 'ch', Thu: 'pa', Fri: 'ju', Sat: 'sh', Sun: 'ya' };

/** One weekday code ("Mon") in the current language ("Du"). */
export const formatDay = (code) => {
  const key = DAY_KEYS[String(code).trim()];
  return key ? i18n.t(`ui.groups.${key}`) : String(code).trim();
};

/** "Mon,Wed" → "Du, Ç" in the current language. */
export function formatDays(value) {
  if (!value) return '';
  return String(value).split(',').filter(Boolean).map(formatDay).join(', ');
}

const EN_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

// Browsers ship no Uzbek month names (Chrome prints "M07"), so Uzbek is spelled out here, as in Dash.jsx
const UZ_LATIN_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const UZ_MONTHS = {
  uz: UZ_LATIN_MONTHS,
  'uz-Latn': UZ_LATIN_MONTHS,
  'uz-Cyrl': ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентабр', 'октабр', 'ноябр', 'декабр'],
};

/** Month (English name like "July", or 1–12) and year in the current language: "Iyul 2026", "Июль 2026". */
export function formatMonthYear(month, year) {
  const index = typeof month === 'number' ? month - 1 : EN_MONTHS.indexOf(String(month).toLowerCase());
  if (index < 0) return [month, year].filter(Boolean).join(' ');
  const date = new Date(Date.UTC(Number(year) || 2000, index, 15));
  const uzNames = UZ_MONTHS[findLanguage(i18n.language).code];
  const name = uzNames ? uzNames[index] : new Intl.DateTimeFormat(intlLocale(i18n.language), { month: 'long', timeZone: 'UTC' }).format(date);
  // Shown on its own, so capitalise it ("iyul" → "Iyul")
  const label = name.charAt(0).toUpperCase() + name.slice(1);
  return year ? `${label} ${year}` : label;
}

const LEVEL_KEYS = {
  beginner: 'ui.groups.boshlangich', elementary: 'ui.groups.elementar', pre_intermediate: 'ui.groups.pre_intermediate',
  intermediate: 'ui.groups.orta', upper_intermediate: 'ui.groups.orta_yuqori', advanced: 'ui.groups.yuqori',
};

/** Group level ("beginner" / "BEGINNER") in the current language ("Boshlang'ich"). */
export function formatLevel(level) {
  if (!level) return '';
  const key = LEVEL_KEYS[String(level).toLowerCase()];
  return key ? i18n.t(key) : String(level).replace(/_/g, ' ');
}

/** Subject (or any record with name / name_uz / name_ru) in the current language. */
export function localizedName(item) {
  if (!item) return '';
  const lang = i18n.language || 'uz';
  if (lang.startsWith('ru')) return item.name_ru || item.name_uz || item.name || '';
  if (lang.startsWith('uz')) return item.name_uz || item.name || item.name_ru || '';
  return item.name || item.name_uz || item.name_ru || '';
}

/** The reason the API gave for a failed request, as one readable line (FastAPI 422 lists included). */
export function apiError(error, fallback) {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map((d) => d?.msg || String(d)).join('; ');
  if (detail && typeof detail === 'object') return detail.message || detail.msg || fallback;
  if (!error?.response && error?.message) return error.message;
  return fallback;
}
