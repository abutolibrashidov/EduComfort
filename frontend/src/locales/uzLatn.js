// Classic Uzbek Latin (o', g', sh, ch) generated from the 2026 Latin strings,
// so both alphabets always carry the same translations.
const LETTERS = { ö: "o'", Ö: "O'", ğ: "g'", Ğ: "G'", ş: "sh", ç: "ch" };

// Ş and Ç become "Sh"/"Ch" in a normal word and "SH"/"CH" in an all-caps one (F.I.Ş. → F.I.SH.)
export const toClassicLatin = (text) =>
    text.replace(/[öÖğĞşç]|([ŞÇ])(\p{Ll})?/gu, (m, cap, next) => {
        if (!cap) return LETTERS[m];
        const two = cap === "Ş" ? "SH" : "CH";
        return next ? two[0] + two[1].toLowerCase() + next : two;
    });

// Deep-copies a locale object, converting every string.
export const classicize = (value) => {
    if (typeof value === "string") return toClassicLatin(value);
    if (Array.isArray(value)) return value.map(classicize);
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, classicize(v)]));
    }
    return value;
};
