import axiosClient from "./axiosClient";

// Learning games: solo games, live rooms with friends, ranked matchmaking and the leaderboard
const data = (p) => p.then((r) => r.data);

export const gamesApi = {
    me: () => data(axiosClient.get("/games/me")),
    startSolo: (game, subject) => data(axiosClient.post("/games/solo/start", { game, subject })),
    finishSolo: (session, answers) => data(axiosClient.post("/games/solo/finish", { session, answers })),

    saveLook: (look) => data(axiosClient.put("/games/me/look", look)),
    createRoom: (subject, look = {}) => data(axiosClient.post("/games/rooms", { subject, ...look })),
    createClassRoom: (opts) => data(axiosClient.post("/games/rooms/class", opts)),
    peekRoom: (code) => data(axiosClient.get(`/games/rooms/${encodeURIComponent(code)}/peek`)),
    joinRoom: (code, look = {}) => data(axiosClient.post(`/games/rooms/${encodeURIComponent(code)}/join`, look)),
    nextStep: (code) => data(axiosClient.post(`/games/rooms/${encodeURIComponent(code)}/next`)),
    kick: (code, playerId) => data(axiosClient.post(`/games/rooms/${encodeURIComponent(code)}/kick`, { player_id: playerId })),
    room: (code) => data(axiosClient.get(`/games/rooms/${encodeURIComponent(code)}`)),
    setSubject: (code, subject) => data(axiosClient.post(`/games/rooms/${encodeURIComponent(code)}/subject`, { subject })),
    startRoom: (code) => data(axiosClient.post(`/games/rooms/${encodeURIComponent(code)}/start`)),
    answer: (code, qi, choice) => data(axiosClient.post(`/games/rooms/${encodeURIComponent(code)}/answer`, { qi, choice })),
    leaveRoom: (code) => data(axiosClient.post(`/games/rooms/${encodeURIComponent(code)}/leave`)),

    findMatch: () => data(axiosClient.post("/games/matchmaking")),
    matchStatus: () => data(axiosClient.get("/games/matchmaking")),
    cancelMatch: () => data(axiosClient.delete("/games/matchmaking")),

    leaderboard: (scope, period) => data(axiosClient.get("/games/leaderboard", { params: { scope, period } })),
};

// Error code from the API ("ROOM_NOT_FOUND", "GAME_LOCKED", ...)
export const gameError = (err) => err?.response?.data?.detail || "NETWORK";
