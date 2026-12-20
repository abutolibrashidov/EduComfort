import { useEffect, useRef, useState } from 'react';
import { gameError, gamesApi } from '../../../api/games';

const POLL_MS = 800;

/** Polls the room and keeps a clock in step with the server. */
export default function useLiveRoom(code) {
    const [room, setRoom] = useState(null);
    const [error, setError] = useState(null);
    const offset = useRef(0);
    const [, force] = useState(0);
    const latest = useRef(0);
    // Polls and answers can come back out of order: never step back to an older state
    const accept = (r) => {
        if (r.serverNow < latest.current) return;
        latest.current = r.serverNow;
        offset.current = r.serverNow - Date.now();
        setRoom(r);
    };
    const pick = (choice) => setRoom((cur) => (cur && cur.status === 'question' && cur.question
        ? { ...cur, question: { ...cur.question, myChoice: choice } } : cur));
    useEffect(() => {
        let alive = true;
        let timer;
        const poll = async () => {
            try {
                const r = await gamesApi.room(code);
                if (!alive) return;
                accept(r);
                setError(null);
                if (r.status === 'finished') {
                    // Results (rating) are saved a moment after the end: one more look, then stop
                    if (r.players.some((p) => p.newRating == null)) timer = setTimeout(poll, 1500);
                    return;
                }
            } catch (e) {
                if (!alive) return;
                const code = gameError(e);
                if (code !== 'NETWORK') { setError(code); return; }
            }
            timer = setTimeout(poll, POLL_MS);
        };
        poll();
        const tick = setInterval(() => force((n) => n + 1), 200);
        return () => { alive = false; clearTimeout(timer); clearInterval(tick); };
    }, [code]);
    const now = () => Date.now() + offset.current;
    return { room, setRoom: accept, pick, error, now };
}
