/**
 * Question bank for the games.
 *
 * Every question has a stable `key`, so a player never meets the same question twice:
 * the caller passes the keys the player has already seen (with when), and fresh questions
 * near the player's tier come first. Only when a subject runs dry are the oldest seen ones reused.
 * Maths is generated, so it never runs dry.
 */
import { CAPITALS, ELEMENTS, ENGLISH, FACTS } from "./data.js";

export const SUBJECTS = ["mix", "math", "en", "geo", "chem", "bio", "phys", "history", "it"];
export const MAX_TIER = 10;

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (list) => list[Math.floor(Math.random() * list.length)];
export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const clampTier = (t) => Math.max(1, Math.min(MAX_TIER, Math.round(t) || 1));

function parsePairs(text) {
  return text.split(/,\s*/).map((p) => p.split("=").map((s) => s.trim())).filter((p) => p.length === 2 && p[0] && p[1]);
}

// ───────────────────────── static pool ─────────────────────────

/** Each item: { key, subject, tier, q, correct, wrong: [3] | null, family } — `family` supplies distractors when wrong is null. */
const POOL = [];
const FAMILIES = {};

function addFamily(name, tier, answers) {
  const k = `${name}:${tier}`;
  FAMILIES[k] = (FAMILIES[k] || []).concat(answers);
}

for (const [tier, text] of Object.entries(ENGLISH)) {
  const t = Number(tier);
  const pairs = parsePairs(text);
  const phrase = t >= 9;
  addFamily("en-uz", t, pairs.map((p) => p[1]));
  addFamily("uz-en", t, pairs.map((p) => p[0]));
  for (const [en, uz] of pairs) {
    POOL.push({ key: `en:${en}`, root: `en:${en}`, subject: "en", tier: t, family: `en-uz:${t}`, correct: uz,
      q: phrase ? `"${en}" iborasining ma'nosi qaysi?` : `"${en}" so'zining tarjimasi qaysi?` });
    POOL.push({ key: `uz:${en}`, root: `en:${en}`, subject: "en", tier: t, family: `uz-en:${t}`, correct: en,
      q: phrase ? `"${uz}" ingliz tilida qanday ifodalanadi?` : `"${uz}" ingliz tilida qanday bo'ladi?` });
  }
}

for (const [tier, text] of Object.entries(CAPITALS)) {
  const t = Number(tier);
  const pairs = parsePairs(text);
  addFamily("capital", t, pairs.map((p) => p[1]));
  addFamily("country", t, pairs.map((p) => p[0]));
  for (const [country, city] of pairs) {
    POOL.push({ key: `cap:${country}`, root: `c:${country}`, subject: "geo", tier: t, family: `capital:${t}`, correct: city, q: `${country}ning poytaxti qaysi shahar?` });
    if (country !== city) {
      POOL.push({ key: `cty:${country}`, root: `c:${country}`, subject: "geo", tier: Math.min(MAX_TIER, t + 1), family: `country:${t}`, correct: country, q: `${city} qaysi davlatning poytaxti?` });
    }
  }
}

for (const [tier, text] of Object.entries(ELEMENTS)) {
  const t = Number(tier);
  const pairs = parsePairs(text);
  addFamily("symbol", t, pairs.map((p) => p[1]));
  addFamily("element", t, pairs.map((p) => p[0]));
  for (const [name, sym] of pairs) {
    POOL.push({ key: `sym:${sym}`, root: `e:${sym}`, subject: "chem", tier: t, family: `symbol:${t}`, correct: sym, q: `${name} elementining kimyoviy belgisi qaysi?` });
    POOL.push({ key: `el:${sym}`, root: `e:${sym}`, subject: "chem", tier: Math.min(MAX_TIER, t + 1), family: `element:${t}`, correct: name, q: `"${sym}" belgisi qaysi elementga tegishli?` });
  }
}

for (const [subject, rows] of Object.entries(FACTS)) {
  rows.forEach(([tier, q, correct, ...wrong], i) => {
    POOL.push({ key: `f:${subject}:${i}:${q.slice(0, 24)}`, subject, tier, q, correct, wrong });
  });
}

export const POOL_SIZE = POOL.length;

function familyAnswers(family) {
  const [name, tier] = family.split(":");
  const t = Number(tier);
  // Same tier first, the neighbours when a tier is small
  return [...(FAMILIES[family] || []), ...(FAMILIES[`${name}:${t + 1}`] || []), ...(FAMILIES[`${name}:${t - 1}`] || [])];
}

function toQuestion(item) {
  let wrong = item.wrong;
  if (!wrong) {
    const seen = new Set([item.correct.toLowerCase()]);
    wrong = [];
    for (const a of shuffle(familyAnswers(item.family))) {
      if (seen.has(a.toLowerCase())) continue;
      seen.add(a.toLowerCase());
      wrong.push(a);
      if (wrong.length === 3) break;
    }
  }
  const options = shuffle([item.correct, ...wrong]);
  return { key: item.key, subject: item.subject, tier: item.tier, q: item.q, options, answer: options.indexOf(item.correct) };
}

/**
 * Picks `count` items for a tier: unseen ones within 2 tiers first (nearest first),
 * then any unseen, then the ones seen longest ago. `seen` is a Map key → time seen.
 */
function choose(items, tier, count, seen) {
  const fresh = [];
  const old = [];
  for (const it of shuffle(items)) (seen.has(it.key) ? old : fresh).push(it);
  fresh.sort((a, b) => Math.abs(a.tier - tier) - Math.abs(b.tier - tier) || (a.tier > tier) - (b.tier > tier));
  old.sort((a, b) => seen.get(a.key) - seen.get(b.key));
  // One question per word or country in a game ("Italiya → ?" and "Rim → ?" give each other away)
  const roots = new Set();
  const out = [];
  for (const it of [...fresh, ...old]) {
    if (it.root && roots.has(it.root)) continue;
    if (it.root) roots.add(it.root);
    out.push(it);
    if (out.length === count) break;
  }
  return out;
}

// ───────────────────────── maths generator ─────────────────────────

function mathTask(tier) {
  switch (tier) {
    case 1: {
      const a = rnd(1, 10), b = rnd(1, 10);
      return Math.random() < 0.5 ? [`${a} + ${b}`, a + b] : [`${Math.max(a, b)} − ${Math.min(a, b)}`, Math.abs(a - b)];
    }
    case 2: {
      const a = rnd(10, 99), b = rnd(10, 99);
      return Math.random() < 0.5 ? [`${a} + ${b}`, a + b] : [`${Math.max(a, b)} − ${Math.min(a, b)}`, Math.abs(a - b)];
    }
    case 3: {
      const a = rnd(2, 9), b = rnd(2, 9);
      return [`${a} × ${b}`, a * b];
    }
    case 4: {
      const b = rnd(2, 9), c = rnd(2, 12);
      if (Math.random() < 0.6) return [`${b * c} : ${b}`, c];
      const a = rnd(11, 15);
      return [`${a} × ${b}`, a * b];
    }
    case 5: {
      if (Math.random() < 0.5) { const a = rnd(12, 99), b = rnd(3, 9); return [`${a} × ${b}`, a * b]; }
      const a = rnd(120, 999), b = rnd(100, 899);
      return Math.random() < 0.5 ? [`${a} + ${b}`, a + b] : [`${Math.max(a, b)} − ${Math.min(a, b)}`, Math.abs(a - b)];
    }
    case 6: {
      const a = rnd(2, 20), b = rnd(2, 9), c = rnd(2, 9);
      return pick([[`${a} + ${b} × ${c}`, a + b * c], [`(${a} + ${b}) × ${c}`, (a + b) * c], [`${b} × ${c} − ${Math.min(a, b * c)}`, b * c - Math.min(a, b * c)]]);
    }
    case 7: {
      if (Math.random() < 0.5) {
        const p = pick([10, 20, 25, 50, 75]);
        const n = rnd(2, 40) * (p === 25 || p === 75 ? 4 : p === 50 ? 2 : 10);
        return [`${n} ning ${p}%`, (n * p) / 100];
      }
      const a = rnd(11, 25);
      return [`${a}²`, a * a];
    }
    case 8: {
      const a = rnd(2, 9), x = rnd(-9, 15), b = rnd(-20, 20);
      const sb = b < 0 ? `− ${-b}` : `+ ${b}`;
      return [`${a}x ${sb} = ${a * x + b},  x = ?`, x];
    }
    case 9: {
      return pick([
        () => { const n = rnd(5, 12); return [`2^${n}`, 2 ** n]; },
        () => { const k = rnd(11, 30); return [`√${k * k}`, k]; },
        () => { const k = rnd(2, 10); return [`${k}³`, k ** 3]; },
        () => { const a = rnd(11, 39), b = rnd(11, 29); return [`${a} × ${b}`, a * b]; },
      ])();
    }
    default: {
      return pick([
        () => { const a = rnd(2, 9), b = rnd(2, 9), c = rnd(5, 40); return [`(−${a}) × ${b} + ${c}`, -a * b + c]; },
        () => { const a = rnd(2, 6), b = rnd(1, 9), x = rnd(-5, 12); return [`${a}(x − ${b}) = ${a * (x - b)},  x = ?`, x]; },
        () => { const a = rnd(12, 49), b = rnd(12, 49); return [`${a} × ${b}`, a * b]; },
        () => { const a = rnd(2, 5), b = rnd(2, 4); return [`${a}^${b} + ${b}^${a}`, a ** b + b ** a]; },
      ])();
    }
  }
}

function numericDistractors(answer) {
  const out = new Set();
  const swap = String(Math.abs(answer)).split("").reverse().join("");
  const cands = shuffle([answer + 1, answer - 1, answer + 2, answer - 2, answer + 10, answer - 10, answer + rnd(3, 9), answer - rnd(3, 9),
    answer < 0 ? -Number(swap) : Number(swap), -answer]);
  for (const c of cands) {
    if (c === answer || out.has(c) || !Number.isFinite(c)) continue;
    if (answer >= 0 && c < 0) continue;
    out.add(c);
    if (out.size === 3) break;
  }
  while (out.size < 3) out.add(answer + out.size + 3);
  return [...out];
}

function mathQuestion(tier, seen, taken) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const [expr, answer] = mathTask(tier);
    const key = `m:${expr}`;
    if (seen.has(key) || taken.has(key)) continue;
    taken.add(key);
    const options = shuffle([answer, ...numericDistractors(answer)]).map(String);
    const q = expr.includes("x = ?") ? expr.replace(",  x = ?", "") : `${expr} = ?`;
    return { key, subject: "math", tier, q, options, answer: options.indexOf(String(answer)), expr, value: answer };
  }
  return null;
}

// ───────────────────────── public builders ─────────────────────────

/** Multiple-choice questions. subject "mix" blends every subject, a quarter of them maths. */
export function quizQuestions({ subject = "mix", tier, count = 10, seen = new Map() }) {
  const t = clampTier(tier);
  const taken = new Set();
  const out = [];
  const mathCount = subject === "math" ? count : subject === "mix" ? Math.round(count / 4) : 0;
  for (let i = 0; i < mathCount; i++) {
    // A little variety: a quarter of the maths comes from the tier below
    const q = mathQuestion(i % 4 === 3 ? Math.max(1, t - 1) : t, seen, taken);
    if (q) out.push(q);
  }
  const rest = count - out.length;
  if (rest > 0) {
    const items = POOL.filter((it) => subject === "mix" || it.subject === subject);
    out.push(...choose(items, t, rest, seen).map(toQuestion));
  }
  return shuffle(out);
}

/** "Is this equation right?" cards for the maths race. */
export function mathRaceCards({ tier, count = 30, seen = new Map() }) {
  const t = clampTier(tier);
  const taken = new Set();
  const cards = [];
  for (let i = 0; i < count; i++) {
    const q = mathQuestion(Math.max(1, t - (i % 3 === 0 ? 1 : 0)), seen, taken);
    if (!q) continue;
    const truthful = Math.random() < 0.5;
    const shown = truthful ? q.value : numericDistractors(q.value)[0];
    const eq = q.expr.includes("x = ?") ? q.expr.replace(/x = \?$/, `x = ${shown}`) : `${q.expr} = ${shown}`;
    cards.push({ key: q.key, eq, correct: truthful, fix: q.expr.includes("x = ?") ? `x = ${q.value}` : `${q.expr} = ${q.value}` });
  }
  return cards;
}

const vocab = (maxWords) => Object.entries(ENGLISH).flatMap(([tier, text]) =>
  parsePairs(text).filter(([en]) => !maxWords || en.split(" ").length <= maxWords).map(([en, uz]) => ({ en, uz, tier: Number(tier) })));

/** Rounds of English–Uzbek pairs to match. */
export function wordMatchRounds({ tier, rounds = 3, pairs = 5, seen = new Map() }) {
  const t = clampTier(tier);
  const items = vocab().map((w) => ({ ...w, key: `wm:${w.en}` }));
  const chosen = choose(items, t, rounds * pairs, seen);
  const out = [];
  for (let r = 0; r < rounds; r++) {
    const set = chosen.slice(r * pairs, (r + 1) * pairs);
    if (set.length) out.push(set.map((w) => ({ key: w.key, en: w.en, uz: w.uz })));
  }
  return out;
}

/** Words to build from shuffled letters, with the Uzbek meaning as the hint. */
export function spellingWords({ tier, count = 8, seen = new Map() }) {
  const t = clampTier(Math.min(tier, 8));
  const items = vocab(1).filter((w) => w.en.length >= 3 && w.en.length <= 11 && /^[a-z]+$/.test(w.en))
    .map((w) => ({ ...w, key: `sp:${w.en}` }));
  return choose(items, t, count, seen).map((w) => {
    let letters = shuffle(w.en.split(""));
    if (letters.join("") === w.en) letters = [...letters.slice(1), letters[0]];
    return { key: w.key, word: w.en, hint: w.uz, letters };
  });
}
