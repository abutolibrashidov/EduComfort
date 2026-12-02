import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

/*
 * Shared mood for the auth mascots (Bars the tiger and Oppoq the polar bear).
 * Forms call setMood / setLook / flash; the mascots only read.
 *
 * moods: idle | watch (eyes follow the typed text) | hide (paws over eyes, password)
 *        | peek (password visible) | think (request in flight) | oops (error) | happy (success)
 */
const noop = () => {};
const MascotCtx = createContext({ mood: 'idle', look: 0, setMood: noop, setLook: noop, flash: noop });

export const MascotProvider = ({ children }) => {
    const [mood, setMoodState] = useState('idle');
    const [look, setLookState] = useState(0);
    const timer = useRef(null);
    useEffect(() => () => clearTimeout(timer.current), []);

    const setMood = useCallback((next) => {
        clearTimeout(timer.current);
        setMoodState(next);
    }, []);

    // Temporary mood that falls back to `after` (idle by default)
    const flash = useCallback((next, ms = 2400, after = 'idle') => {
        clearTimeout(timer.current);
        setMoodState(next);
        timer.current = setTimeout(() => setMoodState(after), ms);
    }, []);

    // `chars` = length of the text being typed; mapped to a -1..1 gaze
    const setLook = useCallback((chars) => {
        setLookState(Math.max(-1, Math.min(1, (chars - 14) / 14)));
    }, []);

    const value = useMemo(() => ({ mood, look, setMood, setLook, flash }), [mood, look, setMood, setLook, flash]);
    return <MascotCtx.Provider value={value}>{children}</MascotCtx.Provider>;
};

export const useMascot = () => useContext(MascotCtx);
