/**
 * /games — learning games: solo games at the player's tier, live rooms with friends (join by code),
 * ranked 1-on-1 against a random player of similar rating, and the rating leaderboard.
 */
import crypto from "node:crypto";
import { createRouter } from "../lib/router.js";
import { db } from "../db/index.js";
import { HttpError, badRequest } from "../lib/errors.js";
import { optInt } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { SUBJECTS, mathRaceCards, quizQuestions, spellingWords, wordMatchRounds } from "../services/games/bank.js";
import { CHARACTERS, LEAGUES, getProfile, leagueOf, loadSeen, markSeen, saveLook, saveResult, shortName, tierOf } from "../services/games/profile.js";
import * as live from "../services/games/rooms.js";

const router = createRouter();
router.use(requireUser);

// Solo games: the subjects each one draws from and the tier it opens at
const GAMES = {
  quiz: { subjects: SUBJECTS, minTier: 1, xpPer: 3 },
  "math-race": { subjects: ["math"], minTier: 1, xpPer: 1 },
  "word-match": { subjects: ["en"], minTier: 1, xpPer: 2 },
  spelling: { subjects: ["en"], minTier: 2, xpPer: 3 },
};
const XP_CAP = 60;
const DAILY_GOAL = 3;

const subjectOf = (value, allowed = SUBJECTS) => (allowed.includes(value) ? value : allowed[0]);
const DAY_MS = 24 * 3600_000;
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

router.get("/me", async (req) => {
  const profile = await getProfile(req.user.id);
  const [today, week] = await Promise.all([
    db("game_results").where("user_id", req.user.id).where("created_at", ">=", startOfToday()).count({ c: "*" }).first(),
    db("game_results").where("user_id", req.user.id).where("created_at", ">=", new Date(Date.now() - 7 * DAY_MS)).sum({ s: "xp" }).first(),
  ]);
  let higher = db("game_profiles as g").join("users as u", "u.id", "g.user_id").where("g.rating", ">", profile.rating).where("g.games_played", ">", 0);
  higher = req.user.institution_id ? higher.where("u.institution_id", req.user.institution_id) : higher.whereNull("u.institution_id");
  const rank = Number((await higher.count({ c: "*" }).first())?.c || 0) + 1;
  const tierStart = 800 + (profile.tier - 1) * 100;
  return {
    rating: profile.rating,
    best_rating: Number(profile.best_rating),
    tier: profile.tier,
    league: profile.league,
    next_league: LEAGUES[LEAGUES.indexOf(profile.league) + 1] || null,
    tier_progress: profile.tier >= 10 ? 100 : Math.max(0, Math.min(100, profile.rating - tierStart)),
    to_next_tier: profile.tier >= 10 ? 0 : tierStart + 100 - profile.rating,
    games_played: Number(profile.games_played),
    wins: Number(profile.wins),
    losses: Number(profile.losses),
    draws: Number(profile.draws),
    today_games: Number(today?.c || 0),
    daily_goal: DAILY_GOAL,
    week_xp: Number(week?.s || 0),
    xp: req.user.xp || 0,
    school_rank: rank,
    character: profile.character,
    nickname: profile.nickname,
    characters: CHARACTERS,
    online: live.onlineCount(),
    games: Object.fromEntries(Object.entries(GAMES).map(([k, g]) => [k, { min_tier: g.minTier, locked: profile.tier < g.minTier, subjects: g.subjects }])),
  };
});

// ───────────────────────── solo ─────────────────────────

const sessions = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) if (now - s.createdAt > 2 * 3600_000) sessions.delete(id);
}, 10 * 60_000).unref();

router.post("/solo/start", async (req) => {
  const game = req.body?.game;
  const def = GAMES[game];
  if (!def) throw badRequest("Unknown game");
  const profile = await getProfile(req.user.id);
  if (profile.tier < def.minTier) throw new HttpError(403, "GAME_LOCKED");
  const subject = subjectOf(req.body?.subject, def.subjects);
  const seen = await loadSeen([req.user.id]);
  const tier = profile.tier;
  let payload;
  let keys;
  if (game === "quiz") {
    payload = { questions: quizQuestions({ subject, tier, count: 10, seen }) };
    keys = payload.questions.map((q) => q.key);
  } else if (game === "math-race") {
    payload = { cards: mathRaceCards({ tier, count: 60, seen }), seconds: 60 };
    keys = []; // only the cards actually answered count as seen (on finish)
  } else if (game === "word-match") {
    payload = { rounds: wordMatchRounds({ tier, seen }) };
    keys = payload.rounds.flat().map((w) => w.key);
  } else {
    payload = { words: spellingWords({ tier, seen }) };
    keys = payload.words.map((w) => w.key);
  }
  await markSeen([req.user.id], keys);
  const id = crypto.randomUUID();
  sessions.set(id, { id, userId: req.user.id, game, subject, tier, payload, createdAt: Date.now() });
  return { session: id, game, subject, tier, league: profile.league, rating: profile.rating, ...payload };
});

router.post("/solo/finish", async (req) => {
  const s = sessions.get(req.body?.session);
  if (!s || s.userId !== req.user.id) throw new HttpError(404, "SESSION_NOT_FOUND");
  sessions.delete(s.id);
  const answers = req.body?.answers;
  let correct = 0;
  let total = 0;
  if (s.game === "quiz") {
    const list = Array.isArray(answers) ? answers : [];
    total = s.payload.questions.length;
    s.payload.questions.forEach((q, i) => { if (list[i] != null && Number(list[i]) === q.answer) correct += 1; });
  } else if (s.game === "math-race") {
    const list = (Array.isArray(answers) ? answers : []).slice(0, s.payload.cards.length);
    total = list.length;
    list.forEach((a, i) => { if (Boolean(a) === s.payload.cards[i].correct) correct += 1; });
    await markSeen([req.user.id], s.payload.cards.slice(0, total).map((c) => c.key));
  } else if (s.game === "word-match") {
    total = s.payload.rounds.flat().length;
    const mistakes = Math.max(0, optInt(answers?.mistakes) ?? total);
    correct = Math.max(0, total - mistakes);
  } else {
    const list = Array.isArray(answers) ? answers : [];
    total = s.payload.words.length;
    s.payload.words.forEach((w, i) => { if (String(list[i] || "").trim().toLowerCase() === w.word) correct += 1; });
  }
  const accuracy = total ? correct / total : 0;
  // Rating follows accuracy, so steady good play moves a player up to harder questions
  let ratingChange = Math.max(-12, Math.min(16, Math.round((accuracy - 0.6) * 40)));
  if (s.game === "math-race" && total < 10) ratingChange = Math.min(0, ratingChange);
  const xp = Math.min(XP_CAP, correct * GAMES[s.game].xpPer + (total ? 5 : 0));
  const saved = await saveResult(req.user, { game: s.game, mode: "solo", subject: s.subject, score: correct, correct, total, xp, ratingChange });
  return {
    correct, total, accuracy: Math.round(accuracy * 100), xp,
    rating: saved.rating, rating_change: saved.ratingChange, tier: saved.tier, league: saved.league,
    tier_up: saved.tier > saved.prevTier, tier_down: saved.tier < saved.prevTier,
  };
});

// ───────────────────────── live rooms ─────────────────────────

router.put("/me/look", async (req) => {
  const p = await saveLook(req.user.id, { character: req.body?.character, nickname: req.body?.nickname });
  return { character: p.character, nickname: p.nickname };
});

// Teachers (and school staff) host class games; they run them and do not play
const HOST_ROLES = ["teacher", "school_teacher", "admin", "super_admin", "institution_admin", "school_owner", "school_principal", "platform_owner"];

router.post("/rooms", async (req) => {
  const look = { nickname: req.body?.nickname, character: req.body?.character };
  const code = await live.createRoom(req.user, { subject: subjectOf(req.body?.subject), ...look });
  await saveLook(req.user.id, look);
  return live.roomState(req.user, code);
});
router.post("/rooms/class", (req) => {
  if (!HOST_ROLES.includes(req.user.role)) throw new HttpError(403, "NOT_TEACHER");
  const code = live.createClassRoom(req.user, { subject: subjectOf(req.body?.subject), count: optInt(req.body?.count), tier: optInt(req.body?.tier) });
  return live.roomState(req.user, code);
});
router.get("/rooms/:code/peek", (req) => live.peekRoom(req.params.code));
router.post("/rooms/:code/join", async (req) => {
  const look = { nickname: req.body?.nickname, character: req.body?.character };
  const code = await live.joinRoom(req.user, req.params.code, look);
  await saveLook(req.user.id, look);
  return live.roomState(req.user, code);
});
router.post("/rooms/:code/next", (req) => live.nextStep(req.user, req.params.code));
router.post("/rooms/:code/kick", (req) => live.kickPlayer(req.user, req.params.code, req.body?.player_id));
router.get("/rooms/:code", (req) => live.roomState(req.user, req.params.code));
router.post("/rooms/:code/subject", (req) => live.setSubject(req.user, req.params.code, subjectOf(req.body?.subject)));
router.post("/rooms/:code/start", (req) => live.startRoom(req.user, req.params.code));
router.post("/rooms/:code/answer", (req) => live.answer(req.user, req.params.code, req.body || {}));
router.post("/rooms/:code/leave", (req) => live.leaveRoom(req.user, req.params.code));

router.post("/matchmaking", (req) => live.joinQueue(req.user));
router.get("/matchmaking", (req) => live.queueStatus(req.user));
router.delete("/matchmaking", (req) => live.leaveQueue(req.user));

// ───────────────────────── leaderboard ─────────────────────────

router.get("/leaderboard", async (req) => {
  const scope = req.query.scope === "global" ? "global" : "school";
  const period = req.query.period === "week" ? "week" : "all";
  const limit = Math.min(optInt(req.query.limit) ?? 50, 100);
  const me = req.user;
  const sameSchool = (q, col = "u.institution_id") => (me.institution_id ? q.where(col, me.institution_id) : q.whereNull(col));

  let rows;
  if (period === "week") {
    let q = db("game_results as r").join("users as u", "u.id", "r.user_id")
      .leftJoin("game_profiles as g", "g.user_id", "r.user_id")
      .where("r.created_at", ">=", new Date(Date.now() - 7 * DAY_MS))
      .groupBy("r.user_id", "u.first_name", "u.last_name", "u.avatar", "u.institution_id", "g.rating")
      .select("r.user_id as id", "u.first_name", "u.last_name", "u.avatar", "u.institution_id", "g.rating")
      .sum({ points: "r.xp" }).count({ games: "r.id" });
    if (scope === "school") q = sameSchool(q);
    rows = (await q.orderBy("points", "desc").limit(500));
  } else {
    let q = db("game_profiles as g").join("users as u", "u.id", "g.user_id").where("g.games_played", ">", 0)
      .select("g.user_id as id", "u.first_name", "u.last_name", "u.avatar", "u.institution_id", "g.rating", "g.games_played as games", "g.wins");
    if (scope === "school") q = sameSchool(q);
    rows = await q.orderBy("g.rating", "desc").orderBy("g.wins", "desc").limit(500);
  }

  const shape = (r, i) => {
    const rating = Number(r.rating) || 800;
    const own = r.institution_id != null && r.institution_id === me.institution_id;
    return {
      rank: i + 1, id: r.id, me: r.id === me.id, avatar: r.avatar || null,
      name: own || r.id === me.id ? [r.first_name, r.last_name].filter(Boolean).join(" ") || shortName(r) : shortName(r),
      rating, tier: tierOf(rating), league: leagueOf(rating),
      points: period === "week" ? Number(r.points) || 0 : rating, games: Number(r.games) || 0,
    };
  };
  const all = rows.map(shape);
  const mine = all.find((r) => r.me) || null;
  return { scope, period, rows: all.slice(0, limit), me: mine && mine.rank > limit ? mine : null, total: all.length };
});

export default router;
