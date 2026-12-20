/**
 * Live multiplayer games, joined with a 6-digit PIN:
 *  - "class": a teacher hosts on the big screen (not a player), students join with the PIN,
 *    pick a nickname and a character, and the teacher moves the game on (like Kahoot);
 *  - "friends": a student opens a room and plays along with friends;
 *  - "ranked": a 1-on-1 against a random player of similar rating, found by matchmaking.
 * State lives in this process and clients poll it about once a second; the room moves on by itself
 * (countdown → question → reveal → … → finished) whenever anyone looks at it.
 * Fine for one server; with several, matchmaking and rooms would need a shared store.
 */
import { HttpError } from "../../lib/errors.js";
import { logger } from "../../lib/logger.js";
import { quizQuestions } from "./bank.js";
import { CHARACTERS, eloChange, getProfile, loadSeen, markSeen, saveResult, shortName, tierOf } from "./profile.js";

export const QUESTION_MS = 15_000;
const REVEAL_MS = 3_500;
const CLASS_REVEAL_MS = 8_000; // the teacher usually presses "Next" sooner
const COUNTDOWN_MS = 4_000;
const MAX_PLAYERS = { friends: 8, class: 80, ranked: 2 };
const AWAY_MS = 20_000; // a player who has not polled for this long has left
const HOST_AWAY_MS = 120_000; // a class lobby whose teacher has gone is closed
const FRIEND_QUESTIONS = 10;
const RANKED_QUESTIONS = 7;

const rooms = new Map();
const queue = new Map(); // userId → matchmaking ticket

/** 6-digit PIN, never starting with 0 so it reads the same everywhere. */
function newCode() {
  let code;
  do {
    code = String(100000 + Math.floor(Math.random() * 900000));
  } while (rooms.has(code));
  return code;
}

const fail = (status, code) => { throw new HttpError(status, code); };
const fullName = (u) => [u.first_name, u.last_name].filter(Boolean).join(" ");

/** Nickname as typed, cleaned; null when it is unusable. */
function cleanNickname(value) {
  const s = String(value || "").replace(/\s+/g, " ").trim().slice(0, 20);
  return s.length >= 2 ? s : null;
}

function playerOf(user, profile, { ranked = false, nickname, character } = {}) {
  return {
    id: user.id,
    user: { id: user.id, institution_id: user.institution_id, first_name: user.first_name, last_name: user.last_name },
    name: cleanNickname(nickname) || (ranked ? shortName(user) : fullName(user) || shortName(user)),
    avatar: user.avatar || null,
    character: CHARACTERS.includes(character) ? character : profile.character,
    rating: profile.rating,
    tier: profile.tier,
    score: 0,
    correct: 0,
    streak: 0,
    answers: {},
    lastSeen: Date.now(),
    left: false,
  };
}

// ───────────────────────── room lifecycle ─────────────────────────

async function prepareQuestions(room) {
  const ids = [...room.players.keys()];
  const tier = room.fixedTier || Math.round([...room.players.values()].reduce((s, p) => s + p.tier, 0) / Math.max(1, ids.length)) || 1;
  const seen = await loadSeen(ids);
  room.tier = tier;
  const count = room.count || (room.mode === "ranked" ? RANKED_QUESTIONS : FRIEND_QUESTIONS);
  room.questions = quizQuestions({ subject: room.subject, tier, count, seen });
  markSeen(ids, room.questions.map((q) => q.key)).catch((err) => logger.warn(`games: markSeen failed (${err.message})`));
}

function beginCountdown(room) {
  room.status = "countdown";
  room.qi = -1;
  room.phaseEndsAt = Date.now() + COUNTDOWN_MS;
}

const active = (room) => [...room.players.values()].filter((p) => !p.left);
const revealMs = (room) => (room.mode === "class" ? CLASS_REVEAL_MS : REVEAL_MS);

function toReveal(room, at) {
  room.status = "reveal";
  room.phaseEndsAt = at + revealMs(room);
  for (const p of room.players.values()) if (!p.answers[room.qi]?.ok) p.streak = 0;
}

function toNextQuestion(room, at) {
  if (room.qi + 1 < room.questions.length) {
    room.status = "question";
    room.qi += 1;
    room.qStartedAt = at;
    room.phaseEndsAt = at + QUESTION_MS;
  } else {
    finish(room);
  }
}

/** Moves the room on to wherever the clock says it should be. */
function tick(room, now = Date.now()) {
  for (const p of room.players.values()) {
    if (!p.left && now - p.lastSeen > AWAY_MS) {
      p.left = true;
      if (room.status === "lobby") room.players.delete(p.id);
    }
  }
  if (room.status === "lobby") {
    if (room.mode === "class") {
      if (now - room.host.lastSeen > HOST_AWAY_MS) rooms.delete(room.code);
    } else if (!room.players.size) rooms.delete(room.code);
    else if (!room.players.has(room.hostId)) room.hostId = room.players.keys().next().value;
    return;
  }
  for (let guard = 0; guard < 50; guard++) {
    if (room.status === "countdown" && now >= room.phaseEndsAt) {
      room.qi = -1;
      toNextQuestion(room, room.phaseEndsAt);
    } else if (room.status === "question") {
      const everyone = active(room).length > 0 && active(room).every((p) => p.answers[room.qi]);
      if (now >= room.phaseEndsAt || everyone) toReveal(room, Math.min(now, room.phaseEndsAt));
      else return;
    } else if (room.status === "reveal" && now >= room.phaseEndsAt) {
      toNextQuestion(room, room.phaseEndsAt);
      if (room.status === "finished") return;
    } else return;
  }
}

function finish(room) {
  room.status = "finished";
  room.finishedAt = Date.now();
  const players = [...room.players.values()].sort((a, b) => b.score - a.score || b.correct - a.correct);
  let place = 0;
  let prevScore = null;
  players.forEach((p, i) => {
    if (p.score !== prevScore) place = i + 1;
    prevScore = p.score;
    p.place = place;
  });
  const total = room.questions.length;
  const ranked = room.mode === "ranked" && players.length === 2;
  for (const p of players) {
    let outcome = null;
    let ratingChange = 0;
    if (ranked) {
      const other = players.find((o) => o.id !== p.id);
      const s = p.score === other.score ? 0.5 : p.score > other.score ? 1 : 0;
      outcome = s === 1 ? "win" : s === 0 ? "loss" : "draw";
      // A player who walked away never wins, even with more points at the time
      if (p.left && !other.left) outcome = "loss";
      ratingChange = eloChange(p.rating, other.rating, outcome === "win" ? 1 : outcome === "loss" ? 0 : 0.5);
    } else if (players.length > 1) {
      outcome = p.place === 1 ? "win" : "loss";
    }
    const winBonus = p.place === 1 && players.length > 1 ? 20 : 0;
    p.xp = p.correct * 10 + winBonus + (p.left ? 0 : 10);
    p.ratingChange = ratingChange;
    p.outcome = outcome;
  }
  room.saving = Promise.all(players.map((p) => saveResult(p.user, {
    game: room.mode === "class" ? "class" : "duel", mode: room.mode, subject: room.subject, score: p.score, correct: p.correct, total,
    xp: p.xp, ratingChange: p.ratingChange, place: p.place, players: players.length, roomCode: room.code, outcome: p.outcome,
  }).then((r) => { p.newRating = r.rating; p.ratingChange = r.ratingChange; p.newLeague = r.league; }))).catch((err) => logger.error(`games: saving room ${room.code} failed: ${err.message}`));
}

// ───────────────────────── public API ─────────────────────────

function getRoom(code) {
  const room = rooms.get(String(code || "").replace(/\D/g, ""));
  if (!room) fail(404, "ROOM_NOT_FOUND");
  return room;
}

const isHost = (room, user) => room.hostId === user.id;

/** A student's own room with friends; the student plays too. */
export async function createRoom(user, { subject = "mix", nickname, character } = {}) {
  const profile = await getProfile(user.id);
  const code = newCode();
  const room = { code, mode: "friends", subject, hostId: user.id, status: "lobby", players: new Map(), questions: [], qi: -1, createdAt: Date.now() };
  room.players.set(user.id, playerOf(user, profile, { nickname, character }));
  rooms.set(code, room);
  return code;
}

/** A teacher's class game: the teacher runs it from the big screen and does not play. */
export function createClassRoom(user, { subject = "mix", count = 10, tier = null } = {}) {
  const code = newCode();
  const room = {
    code, mode: "class", subject, hostId: user.id, host: { id: user.id, name: fullName(user) || shortName(user), lastSeen: Date.now() },
    count: Math.max(3, Math.min(30, Number(count) || 10)), fixedTier: tier ? Math.max(1, Math.min(10, Number(tier))) : null,
    status: "lobby", players: new Map(), questions: [], qi: -1, createdAt: Date.now(),
  };
  rooms.set(code, room);
  return code;
}

/** What the PIN screen shows before joining. */
export function peekRoom(code) {
  const room = getRoom(code);
  tick(room);
  return {
    code: room.code, mode: room.mode, status: room.status, subject: room.subject,
    host: room.mode === "class" ? room.host.name : room.players.get(room.hostId)?.name || null,
    players: room.players.size, joinable: room.mode !== "ranked" && room.status === "lobby" && room.players.size < MAX_PLAYERS[room.mode],
    taken: [...room.players.values()].map((p) => p.name),
  };
}

export async function joinRoom(user, code, { nickname, character } = {}) {
  const room = getRoom(code);
  tick(room);
  if (room.players.has(user.id)) {
    const p = room.players.get(user.id);
    p.left = false;
    p.lastSeen = Date.now();
    return room.code;
  }
  if (isHost(room, user)) return room.code;
  if (room.kicked?.has(user.id)) fail(403, "KICKED");
  if (room.mode === "ranked") fail(403, "ROOM_PRIVATE");
  if (room.status !== "lobby") fail(409, "ROOM_STARTED");
  if (room.players.size >= MAX_PLAYERS[room.mode]) fail(409, "ROOM_FULL");
  const name = cleanNickname(nickname);
  if (room.mode === "class" && !name) fail(422, "NAME_REQUIRED");
  if (name && [...room.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase())) fail(409, "NAME_TAKEN");
  const profile = await getProfile(user.id);
  room.players.set(user.id, playerOf(user, profile, { nickname: name, character }));
  return room.code;
}

export async function startRoom(user, code) {
  const room = getRoom(code);
  tick(room);
  if (!isHost(room, user)) fail(403, "NOT_HOST");
  if (room.status !== "lobby") fail(409, "ROOM_STARTED");
  if (room.players.size < (room.mode === "class" ? 1 : 2)) fail(409, "NEED_PLAYERS");
  room.status = "preparing";
  await prepareQuestions(room);
  beginCountdown(room);
  return view(room, user.id);
}

/** The host skips ahead: ends the question now, or moves past the answer screen. */
export function nextStep(user, code) {
  const room = getRoom(code);
  if (!isHost(room, user)) fail(403, "NOT_HOST");
  tick(room);
  const now = Date.now();
  if (room.status === "question") toReveal(room, now);
  else if (room.status === "reveal") toNextQuestion(room, now);
  else if (room.status === "countdown") { room.qi = -1; toNextQuestion(room, now); }
  return view(room, user.id);
}

export function setSubject(user, code, subject) {
  const room = getRoom(code);
  if (!isHost(room, user) || room.status !== "lobby") fail(403, "NOT_HOST");
  room.subject = subject;
  return view(room, user.id);
}

/** The teacher removes someone from the lobby (a rude nickname, a stranger). */
export function kickPlayer(user, code, playerId) {
  const room = getRoom(code);
  if (!isHost(room, user) || room.mode !== "class") fail(403, "NOT_HOST");
  room.players.delete(Number(playerId));
  (room.kicked ||= new Set()).add(Number(playerId));
  return view(room, user.id);
}

export function leaveRoom(user, code) {
  const room = rooms.get(String(code || "").replace(/\D/g, ""));
  if (!room) return { ok: true };
  if (room.mode === "class" && isHost(room, user)) {
    // The teacher closing the game ends it for everyone
    if (room.status === "lobby") rooms.delete(room.code);
    else if (room.status !== "finished") finish(room);
    return { ok: true };
  }
  const p = room.players.get(user.id);
  if (p) {
    if (room.status === "lobby") room.players.delete(user.id);
    else p.left = true;
  }
  tick(room);
  return { ok: true };
}

export function answer(user, code, { qi, choice }) {
  const room = getRoom(code);
  tick(room);
  const p = room.players.get(user.id);
  if (!p) fail(403, "NOT_IN_ROOM");
  p.lastSeen = Date.now();
  if (room.status !== "question" || Number(qi) !== room.qi) fail(409, "TOO_LATE");
  if (p.answers[room.qi]) return view(room, user.id);
  const q = room.questions[room.qi];
  const ms = Math.max(0, Date.now() - room.qStartedAt);
  const ok = Number(choice) === q.answer;
  p.streak = ok ? p.streak + 1 : 0;
  // Up to 1000 points: half for being right, half for being quick, +100 per streak step from 3 on
  const points = ok ? 500 + Math.round(500 * Math.max(0, 1 - ms / QUESTION_MS)) + (p.streak >= 3 ? 100 : 0) : 0;
  p.answers[room.qi] = { choice: Number(choice), ok, ms, points };
  p.score += points;
  if (ok) p.correct += 1;
  tick(room);
  return view(room, user.id);
}

export function roomState(user, code) {
  const room = getRoom(code);
  if (isHost(room, user) && room.mode === "class") {
    room.host.lastSeen = Date.now();
  } else {
    const p = room.players.get(user.id);
    if (!p) fail(403, room.kicked?.has(user.id) ? "KICKED" : "NOT_IN_ROOM");
    p.lastSeen = Date.now();
    if (p.left && room.status !== "finished") p.left = false;
  }
  tick(room);
  return view(room, user.id);
}

function view(room, meId) {
  const q = room.questions[room.qi];
  const showQ = (room.status === "question" || room.status === "reveal") && q;
  const reveal = room.status === "reveal" || room.status === "finished";
  const hostView = room.mode === "class" && room.hostId === meId;
  const players = [...room.players.values()].map((p) => {
    const a = p.answers[room.qi];
    return {
      id: p.id, name: p.name, avatar: p.avatar, character: p.character, tier: p.tier, rating: p.rating, score: p.score, correct: p.correct,
      streak: p.streak, left: p.left, answered: Boolean(a),
      lastOk: reveal && a ? a.ok : null, lastPoints: reveal && a ? a.points : null,
      place: p.place ?? null, xp: p.xp ?? null, ratingChange: p.ratingChange ?? null, newRating: p.newRating ?? null, newLeague: p.newLeague ?? null, outcome: p.outcome ?? null,
    };
  }).sort((a, b) => b.score - a.score);
  const mine = room.players.get(meId)?.answers[room.qi];
  // How many picked each option: the teacher sees it live, everyone after the reveal
  const counts = showQ && (hostView || room.status === "reveal")
    ? q.options.map((_, i) => [...room.players.values()].filter((p) => p.answers[room.qi]?.choice === i).length)
    : null;
  return {
    code: room.code, mode: room.mode, subject: room.subject, status: room.status, hostId: room.hostId, me: meId, isHost: room.hostId === meId,
    host: room.mode === "class" ? room.host.name : null,
    tier: room.tier ?? room.fixedTier ?? null, serverNow: Date.now(), phaseEndsAt: room.phaseEndsAt ?? null, questionMs: QUESTION_MS,
    qi: room.qi, total: room.questions.length || room.count || (room.mode === "ranked" ? RANKED_QUESTIONS : FRIEND_QUESTIONS),
    question: showQ ? {
      q: q.q, options: q.options, subject: q.subject, tier: q.tier,
      answer: room.status === "reveal" || hostView ? q.answer : undefined,
      myChoice: mine ? mine.choice : null, myPoints: room.status === "reveal" && mine ? mine.points : null,
      counts,
    } : null,
    players,
  };
}

// ───────────────────────── matchmaking ─────────────────────────

/** How far apart two ratings may be: starts tight, widens the longer someone waits. */
const ratingWindow = (waitedMs) => 100 + Math.floor(waitedMs / 1000) * 20;

export async function joinQueue(user) {
  const existing = queue.get(user.id);
  if (existing?.code && rooms.has(existing.code)) return queueStatus(user);
  const profile = await getProfile(user.id);
  queue.set(user.id, { user, profile, since: Date.now(), lastSeen: Date.now(), code: null });
  await tryMatch(user.id);
  return queueStatus(user);
}

async function tryMatch(userId) {
  const me = queue.get(userId);
  if (!me || me.code) return;
  const now = Date.now();
  let best = null;
  for (const [id, t] of queue) {
    if (id === userId || t.code || now - t.lastSeen > 8_000) continue;
    const gap = Math.abs(t.profile.rating - me.profile.rating);
    if (gap > ratingWindow(now - Math.min(t.since, me.since))) continue;
    if (!best || gap < best.gap) best = { t, gap };
  }
  if (!best) return;
  const other = best.t;
  const code = newCode();
  const room = { code, mode: "ranked", subject: "mix", hostId: me.user.id, status: "preparing", players: new Map(), questions: [], qi: -1, createdAt: now };
  room.players.set(me.user.id, playerOf(me.user, me.profile, { ranked: true }));
  room.players.set(other.user.id, playerOf(other.user, other.profile, { ranked: true }));
  me.code = code;
  other.code = code;
  rooms.set(code, room);
  await prepareQuestions(room);
  beginCountdown(room);
}

export async function queueStatus(user) {
  const t = queue.get(user.id);
  if (!t) return { status: "idle" };
  t.lastSeen = Date.now();
  if (!t.code) await tryMatch(user.id);
  if (t.code) {
    queue.delete(user.id);
    const room = rooms.get(t.code);
    const opponent = room ? [...room.players.values()].find((p) => p.id !== user.id) : null;
    return { status: "matched", code: t.code, opponent: opponent ? { name: opponent.name, rating: opponent.rating, tier: tierOf(opponent.rating), avatar: opponent.avatar, character: opponent.character } : null };
  }
  const waiting = [...queue.values()].filter((x) => !x.code && Date.now() - x.lastSeen < 8_000).length;
  return { status: "searching", waitedMs: Date.now() - t.since, inQueue: waiting, rating: t.profile.rating };
}

export function leaveQueue(user) {
  queue.delete(user.id);
  return { status: "idle" };
}

export function onlineCount() {
  let n = 0;
  for (const r of rooms.values()) if (r.status !== "finished") n += active(r).length;
  return n + queue.size;
}

// Forget finished and abandoned rooms and stale tickets
setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) {
    tick(r, now);
    if ((r.status === "finished" && now - r.finishedAt > 15 * 60_000) || now - r.createdAt > 3 * 3600_000) rooms.delete(code);
  }
  for (const [id, t] of queue) if (now - t.lastSeen > 30_000) queue.delete(id);
}, 10_000).unref();
