import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Building2, Check, CheckCircle2, GraduationCap, KeyRound, Phone, Send, UserPlus, UserRound, Users, Wallet } from 'lucide-react';

const STEP_MS = 4800;
const EASE = [0.22, 1, 0.36, 1];

// Items appear one after another inside a scene
const seq = (i, base = 0.25) => ({
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: { delay: base + i * 0.45, duration: 0.45, ease: EASE },
});

// Text that types itself in
const Typed = ({ text, delay = 0 }) => {
    const reduced = useReducedMotion();
    const [n, setN] = useState(reduced ? text.length : 0);
    useEffect(() => {
        if (reduced) return undefined;
        let i = 0;
        let iv;
        const start = setTimeout(() => {
            iv = setInterval(() => { i += 1; setN(i); if (i >= text.length) clearInterval(iv); }, 55);
        }, delay * 1000);
        return () => { clearTimeout(start); clearInterval(iv); };
    }, [text, delay, reduced]);
    return <>{text.slice(0, n)}{n < text.length && <i className="hm-demo__caret" />}</>;
};

const SceneRegister = ({ d }) => (
    <div className="hm-demo__form">
        <div className="hm-demo__field"><Building2 size={15} /><span><small>{d.centre}</small><Typed text="Sodiqov o'quv markazi" delay={0.3} /></span></div>
        <div className="hm-demo__field"><Phone size={15} /><span><small>{d.phone}</small><Typed text="+998 90 710 01 00" delay={1.6} /></span></div>
        <motion.div className="hm-demo__btn" initial={{ scale: 1 }} animate={{ scale: [1, 0.95, 1] }} transition={{ delay: 2.9, duration: 0.35 }}>
            {d.submit}
        </motion.div>
        <motion.div className="hm-demo__toast" {...seq(0, 3.3)}><CheckCircle2 size={16} />{d.created}</motion.div>
    </div>
);

const SceneAccounts = ({ d }) => {
    const rows = [
        ['Malika Rashidova', d.teacher, d.english, 'indigo'],
        ['Jahongir Usmonov', d.teacher, d.maths, 'indigo'],
        ['Dilshod Karimov', d.student, d.english, 'green'],
        ['Zarina Tursunova', d.student, d.maths, 'green'],
    ];
    return (
        <div className="hm-demo__list">
            <div className="hm-demo__listhead"><Users size={15} />{d.people}<span className="hm-demo__add"><UserPlus size={14} />{d.add}</span></div>
            {rows.map(([name, role, subj, tone], i) => (
                <motion.div key={name} className="hm-demo__row" {...seq(i)}>
                    <span className="hm-demo__ava">{name.split(' ').map((w) => w[0]).join('')}</span>
                    <span className="hm-demo__who"><b>{name}</b><small>{subj}</small></span>
                    <span className={`hm-demo__tag hm-demo__tag--${tone}`}>{role}</span>
                </motion.div>
            ))}
        </div>
    );
};

const SceneCredentials = ({ d }) => (
    <div className="hm-demo__cred">
        <motion.div className="hm-demo__card" {...seq(0, 0.2)}>
            <span className="hm-demo__ava hm-demo__ava--lg">DK</span>
            <b>Dilshod Karimov</b>
            <div className="hm-demo__kv"><Phone size={14} /><span>{d.login}</span><code>+998 90 710 02 01</code></div>
            <div className="hm-demo__kv"><KeyRound size={14} /><span>{d.password}</span><code><Typed text="••••••••" delay={1} /></code></div>
        </motion.div>
        <motion.div className="hm-demo__toast" {...seq(0, 2.4)}><Send size={15} />{d.sent}</motion.div>
    </div>
);

const SceneEveryone = ({ d }) => (
    <div className="hm-demo__panels">
        <motion.div className="hm-demo__mini" {...seq(0)}>
            <span className="hm-demo__mini-head"><UserRound size={14} />{d.teacher}</span>
            <p>{d.attendance}</p>
            {['Dilshod K.', 'Zarina T.'].map((n, i) => (
                <div key={n} className="hm-demo__tick"><span>{n}</span>
                    <motion.i initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.9 + i * 0.4, type: 'spring', stiffness: 420, damping: 18 }}><Check size={12} strokeWidth={3} /></motion.i>
                </div>
            ))}
        </motion.div>
        <motion.div className="hm-demo__mini" {...seq(1)}>
            <span className="hm-demo__mini-head"><GraduationCap size={14} />{d.student}</span>
            <p>{d.score}</p>
            <div className="hm-demo__bar"><motion.span initial={{ width: 0 }} animate={{ width: '86%' }} transition={{ delay: 1.2, duration: 1.1, ease: EASE }} /></div>
            <strong className="hm-demo__big">86%</strong>
        </motion.div>
        <motion.div className="hm-demo__mini" {...seq(2)}>
            <span className="hm-demo__mini-head"><Wallet size={14} />{d.parent}</span>
            <p>{d.payment}</p>
            <strong className="hm-demo__big">500 000</strong>
            <motion.span className="hm-demo__tag hm-demo__tag--green" {...seq(0, 2)}>{d.paid}</motion.span>
        </motion.div>
    </div>
);

const SCENES = [SceneRegister, SceneAccounts, SceneCredentials, SceneEveryone];

/*
 * A short, looping walkthrough under "How it works": a browser window that plays each of the
 * four steps (register -> admin adds people -> logins handed out -> everyone signs in).
 * Auto-advances; the step buttons jump to a scene. Reduced motion shows the scenes without movement.
 */
export default function HowDemo({ steps }) {
    const { t } = useTranslation();
    const d = t('pub.home.how.demo', { returnObjects: true });
    const [step, setStep] = useState(0);
    const [paused, setPaused] = useState(false);

    useEffect(() => {
        if (paused) return undefined;
        const id = setTimeout(() => setStep((s) => (s + 1) % SCENES.length), STEP_MS);
        return () => clearTimeout(id);
    }, [step, paused]);

    if (!d || typeof d !== 'object') return null;
    const Scene = SCENES[step];

    return (
        <div className="hm-demo" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
            <div className="hm-demo__tabs" role="tablist" aria-label={d.label}>
                {steps.map((s, i) => (
                    <button key={s.title} type="button" role="tab" aria-selected={step === i}
                        className={`hm-demo__tab${step === i ? ' is-active' : ''}`} onClick={() => setStep(i)}>
                        <span className="hm-demo__tab-n">{i + 1}</span>
                        <span className="hm-demo__tab-t">{s.title}</span>
                        {step === i && !paused && (
                            <motion.span className="hm-demo__tab-bar" key={`bar-${step}`}
                                initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: STEP_MS / 1000, ease: 'linear' }} />
                        )}
                    </button>
                ))}
            </div>
            <div className="hm-demo__window" aria-live="polite">
                <div className="hm-demo__chrome" aria-hidden="true"><i /><i /><i /><span>educomfort.uz</span></div>
                <div className="hm-demo__stage">
                    <AnimatePresence mode="wait">
                        <motion.div key={step} className="hm-demo__scene"
                            initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }}
                            transition={{ duration: 0.35, ease: EASE }}>
                            <Scene d={d} />
                        </motion.div>
                    </AnimatePresence>
                </div>
            </div>
        </div>
    );
}
