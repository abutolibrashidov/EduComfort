/**
 * Game profile of a player: rating (which sets the difficulty tier and league), the questions
 * they have already seen, and saving a finished game (results row, rating, XP on the user).
 */
import { db } from "../../db/index.js";

export const START_RATING = 800;

/** Characters a player can appear as in live games (pictures in frontend/src/assets/characters). */
export const CHARACTERS = [
  "deer", "skeleton", "fox", "panda", "cat", "owl", "robot", "alien", "ghost",
  "ninja", "astronaut", "dragon", "penguin", "frog", "lion", "unicorn", "bear", "wizard",
  "vampire", "superhero", "tiger", "koala", "monkey", "dog", "rabbit", "trex", "octopus", "shark", "pumpkin", "invader",
];
const defaultCharacter = (userId) => CHARACTERS[Number(userId) % CHARACTERS.length];
const XP_PER_LEVEL = 1000; // same scale as /gamification

/** Tier 1–10: every 100 rating points is one level of harder questions. */
export const tierOf = (rating) => Math.max(1, Math.min(10, Math.floor(((rating ?? START_RATING) - START_RATING) / 100) + 1));

/** Two tiers per league. */
export const LEAGUES = ["bronze", "silver", "gold", "platinum", "diamond"];
export const leagueOf = (rating) => LEAGUES[Math.min(4, Math.floor((tierOf(rating) - 1) / 2))];

export async function getProfile(userId) {
  let row = await db("game_profiles").where("user_id", userId).first();
  if (!row) {
    await db("game_profiles").insert({ user_id: userId, rating: START_RATING, best_rating: START_RATING }).onConflict("user_id").ignore();
    row = await db("game_profiles").where("user_id", userId).first();
  }
  return {
    ...row, rating: Number(row.rating), tier: tierOf(Number(row.rating)), league: leagueOf(Number(row.rating)),
    character: CHARACTERS.includes(row.character) ? row.character : defaultCharacter(userId),
    nickname: row.nickname || null,
  };
}

/** The character and nickname a player last chose, offered again next time. */
export async function saveLook(userId, { character, nickname }) {
  await getProfile(userId);
  const patch = {};
  if (CHARACTERS.includes(character)) patch.character = character;
  if (nickname !== undefined) patch.nickname = String(nickname || "").replace(/\s+/g, " ").trim().slice(0, 20) || null;
  if (Object.keys(patch).length) await db("game_profiles").where("user_id", userId).update(patch);
  return getProfile(userId);
}

/** Map question key → when the given players saw it (latest of them). */
export async function loadSeen(userIds) {
  const rows = await db("game_seen_questions").whereIn("user_id", userIds).select("qkey", "seen_at");
  const seen = new Map();
  for (const r of rows) {
    const t = new Date(r.seen_at).getTime() || 0;
    if (!seen.has(r.qkey) || seen.get(r.qkey) < t) seen.set(r.qkey, t);
  }
  return seen;
}

export async function markSeen(userIds, keys) {
  if (!keys.length) return;
  const now = new Date();
  const rows = userIds.flatMap((user_id) => keys.map((qkey) => ({ user_id, qkey: String(qkey).slice(0, 160), seen_at: now })));
  for (let i = 0; i < rows.length; i += 200) {
    await db("game_seen_questions").insert(rows.slice(i, i + 200)).onConflict(["user_id", "qkey"]).merge(["seen_at"]);
  }
}

/** Elo for a 1-on-1: score 1 = win, 0.5 = draw, 0 = loss. */
export function eloChange(rating, opponent, score, k = 32) {
  const expected = 1 / (1 + 10 ** ((opponent - rating) / 400));
  return Math.round(k * (score - expected));
}

/**
 * Saves one player's finished game: a results row, the new rating and win/loss counts,
 * and the XP on the user (which also drives the platform level).
 * outcome: "win" | "loss" | "draw" | null (solo)
 */
export async function saveResult(user, { game, mode, subject, score = 0, correct = 0, total = 0, xp = 0, ratingChange = 0, place = null, players = 1, roomCode = null, outcome = null }) {
  const profile = await getProfile(user.id);
  const rating = Math.max(START_RATING, profile.rating + ratingChange);
  await db.transaction(async (trx) => {
    await trx("game_results").insert({
      user_id: user.id, institution_id: user.institution_id ?? null, game, mode, subject, score, correct, total, xp,
      rating_change: rating - profile.rating, place, players, room_code: roomCode, created_at: new Date(),
    });
    await trx("game_profiles").where("user_id", user.id).update({
      rating,
      best_rating: Math.max(Number(profile.best_rating) || START_RATING, rating),
      games_played: Number(profile.games_played) + 1,
      wins: Number(profile.wins) + (outcome === "win" ? 1 : 0),
      losses: Number(profile.losses) + (outcome === "loss" ? 1 : 0),
      draws: Number(profile.draws) + (outcome === "draw" ? 1 : 0),
      updated_at: new Date(),
    });
    if (xp > 0) {
      const u = await trx("users").where("id", user.id).first("xp", "level");
      const total = (Number(u?.xp) || 0) + xp;
      const level = Math.max(Number(u?.level) || 1, Math.floor(total / XP_PER_LEVEL) + 1);
      await trx("users").where("id", user.id).update({ xp: total, level, last_activity_date: new Date() });
    }
  });
  return { rating, ratingChange: rating - profile.rating, tier: tierOf(rating), league: leagueOf(rating), prevTier: profile.tier };
}

/** "Malika S." — what other players see of someone outside their own school. */
export function shortName(u) {
  const first = (u.first_name || "").trim();
  const last = (u.last_name || "").trim();
  return [first || u.username || "O'yinchi", last ? `${last[0]}.` : ""].filter(Boolean).join(" ");
}
