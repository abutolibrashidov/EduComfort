import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { message } from 'antd';
import { ArrowLeft, Building2, Check, CheckCircle2, GitBranch, History, Info, KeyRound, Lock, Mail, MapPin, PartyPopper, Pencil, Phone, School, User } from 'lucide-react';
import axiosClient from '../../api/axiosClient';
import { saveSession } from '../../api/session';
import { googleLogin, useGoogleSignIn } from '../../api/google';
import { ROLE_HOME } from '../../api/auth';
import Button from '../../components/public/Button';
import Stepper from '../../components/public/Stepper';
import IconChip from '../../components/public/IconChip';
import { Checkbox, PasswordField, PhoneField, SelectField, TextField, formatUzPhone } from '../../components/public/Input';
import { GoogleIcon } from '../../components/public/BrandIcons';
import { cx, useReducedMotion } from '../../components/public/hooks';
import { useMascot } from '../../components/mascots/MascotContext';
import PlanPicker from '../../components/public/PlanPicker';
import { readPlan } from '../../constants/pricing';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const MAX_BRANCHES = 20;
const DRAFT_KEY = 'ec_register_draft';
// Never persisted: secrets and the consent tick must be re-entered.
const DRAFT_FIELDS = ['institution_name', 'region', 'branches', 'full_name', 'phone', 'email'];

const readDraft = () => {
    try {
        const raw = sessionStorage.getItem(DRAFT_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch { return null; }
};
const writeDraft = (values) => {
    try {
        const data = Object.fromEntries(DRAFT_FIELDS.map((k) => [k, values[k]]));
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify(data));
    } catch { /* storage unavailable */ }
};
const clearDraft = () => { try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } };

const STEP_FIELDS = [
    ['institution_name', 'region', 'branches'],
    ['full_name', 'phone', 'email'],
    ['password', 'confirm', 'agreement'],
];
const CONFETTI_COLORS = ['#0061f2', '#3b82f6', '#7c3aed', '#10b981', '#f59e0b', '#ef4444'];

/* Deterministic pseudo-random in [0, 1) so the confetti layout is stable across renders. */
const rand = (i, k) => {
    const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return x - Math.floor(x);
};
const CONFETTI = Array.from({ length: 90 }, (_, i) => ({
    id: i,
    left: rand(i, 1) * 100,
    delay: rand(i, 2) * 0.6,
    duration: 2.4 + rand(i, 3) * 1.8,
    drift: (rand(i, 4) - 0.5) * 240,
    rotate: (rand(i, 5) - 0.5) * 900,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    scale: 0.6 + rand(i, 6) * 0.8,
}));

const Confetti = () => {
    const pieces = CONFETTI;
    return (
        <div className="confetti" aria-hidden="true">
            {pieces.map((p) => (
                <motion.span key={p.id} style={{ left: `${p.left}%`, background: p.color, scale: p.scale }}
                    initial={{ y: 0, x: 0, rotate: 0, opacity: 1 }}
                    animate={{ y: '110vh', x: p.drift, rotate: p.rotate, opacity: [1, 1, 0] }}
                    transition={{ duration: p.duration, delay: p.delay, ease: [0.2, 0.6, 0.4, 1] }} />
            ))}
        </div>
    );
};

// Maps backend errors to a translated message and, when possible, the field it belongs to.
const parseRegisterError = (err, t) => {
    if (!err?.response) return { message: t('pub.login.errNetwork') };
    const { status, data } = err.response;
    const detail = typeof data?.detail === 'string' ? data.detail.toLowerCase() : '';
    if (status === 429) return { message: t('pub.register.tooMany') };
    if (detail.includes('phone') && detail.includes('already')) return { field: 'phone', message: t('pub.register.phoneTaken') };
    if (detail.includes('email') && detail.includes('already')) return { field: 'email', message: t('pub.register.emailTaken') };
    if (detail.includes('already')) return { message: t('pub.register.exists') };
    if (detail.includes('invalid phone')) return { field: 'phone', message: t('pub.register.phoneInvalid') };
    if (detail.includes('invalid email')) return { field: 'email', message: t('pub.register.emailInvalid') };
    if (detail.includes('password too short')) return { field: 'password', message: t('pub.common.minChars', { n: MIN_PASSWORD }) };
    if (detail.includes('full name')) return { field: 'full_name', message: t('pub.register.nameShort') };
    if (detail.includes('institution name')) return { field: 'institution_name', message: t('pub.common.required') };
    return { message: t('pub.register.failed') };
};
const registerErrorMessage = (err, t) => parseRegisterError(err, t).message;
const stepOfField = (field) => STEP_FIELDS.findIndex((keys) => keys.includes(field));

const CenterRegistration = () => {
    const { t } = useTranslation();
    const reduced = useReducedMotion();
    const [searchParams, setSearchParams] = useSearchParams();
    const instType = (searchParams.get('type') || 'CENTER').toUpperCase() === 'SCHOOL' ? 'SCHOOL' : 'CENTER';
    const isSchool = instType === 'SCHOOL';
    const location = useLocation();
    const googleSignIn = useGoogleSignIn();
    // Set when the owner arrived from "Sign in with Google" or linked Google here:
    // { token, email, first_name, last_name }. The password then becomes optional.
    const [google, setGoogle] = useState(() => location.state?.google || null);
    const [googleLoading, setGoogleLoading] = useState(false);

    const [step, setStep] = useState(0);
    const [direction, setDirection] = useState(1);
    const [draft] = useState(readDraft);
    const [values, setValues] = useState(() => ({
        institution_name: '', region: '', branches: '1',
        full_name: '', phone: '', email: '',
        ...(draft || {}),
        ...(google ? {
            full_name: `${google.first_name} ${google.last_name}`.trim() || draft?.full_name || '',
            email: google.email,
        } : {}),
        password: '', confirm: '', agreement: false,
    }));
    const [showDraftNote, setShowDraftNote] = useState(() => !!draft && DRAFT_FIELDS.some((k) => draft[k] && draft[k] !== '1'));
    const [serverErrors, setServerErrors] = useState({});
    const [checking, setChecking] = useState(false);
    const headRef = useRef(null);
    const [errors, setErrors] = useState({});
    const [touched, setTouched] = useState({});
    const [shake, setShake] = useState(0);
    const [loading, setLoading] = useState(false);
    const [done, setDone] = useState(false);
    const mascot = useMascot();
    // SMS check of the owner's phone, only when the backend asks for it (REQUIRE_PHONE_VERIFICATION).
    // sentFor / verifiedFor hold the number the code belongs to, so editing the phone starts over.
    const [otp, setOtp] = useState({ required: false, sentFor: null, verifiedFor: null, token: null, code: '', error: '', cooldown: 0 });

    useEffect(() => {
        axiosClient.get('/auth/config')
            .then(({ data }) => setOtp((o) => ({ ...o, required: !!data?.phone_verification_required })))
            .catch(() => {});
    }, []);
    useEffect(() => {
        if (otp.cooldown <= 0) return undefined;
        const id = setTimeout(() => setOtp((o) => ({ ...o, cooldown: o.cooldown - 1 })), 1000);
        return () => clearTimeout(id);
    }, [otp.cooldown]);

    // Keep the non-secret answers across reloads / accidental navigation (this tab only).
    useEffect(() => { if (!done) writeDraft(values); }, [values, done]);
    // Move focus to the top of the form on every step so keyboard and screen-reader users follow along.
    const firstRender = useRef(true);
    useEffect(() => {
        if (firstRender.current) { firstRender.current = false; return; }
        headRef.current?.focus({ preventScroll: false });
    }, [step]);

    const steps = t('pub.register.steps', { returnObjects: true });
    const regions = t('pub.register.regions', { returnObjects: true });

    const validate = (v) => {
        const e = {};
        const req = t('pub.common.required');
        if (!v.institution_name.trim()) e.institution_name = req;
        else if (v.institution_name.trim().length < 2) e.institution_name = t('pub.common.minChars', { n: 2 });
        if (!v.region) e.region = req;
        const branches = Number(v.branches);
        if (!v.branches) e.branches = req;
        else if (!Number.isInteger(branches) || branches < 1 || branches > MAX_BRANCHES) {
            e.branches = t('pub.register.branchesRange', { max: MAX_BRANCHES });
        }
        if (!v.full_name.trim()) e.full_name = req;
        else if (v.full_name.trim().length < 2) e.full_name = t('pub.register.nameShort');
        if (!v.phone) e.phone = req;
        else if (v.phone.length !== 9) e.phone = t('pub.register.phoneInvalid');
        if (v.email && !EMAIL_RE.test(v.email.trim())) e.email = t('pub.register.emailInvalid');
        const passwordRequired = !google || v.password || v.confirm;
        if (passwordRequired) {
            if (!v.password) e.password = req;
            else if (v.password.length < MIN_PASSWORD) e.password = t('pub.common.minChars', { n: MIN_PASSWORD });
            if (!v.confirm) e.confirm = req;
            else if (v.confirm !== v.password) e.confirm = t('pub.register.mismatch');
        }
        if (!v.agreement) e.agreement = t('pub.register.agreeRequired');
        // Server-side findings (taken phone/email) stay until that field changes.
        Object.entries(serverErrors).forEach(([k, msg]) => { if (msg && !e[k]) e[k] = msg; });
        return e;
    };

    const update = (key, val) => {
        const next = { ...values, [key]: val };
        setValues(next);
        if (serverErrors[key]) {
            setServerErrors((s) => ({ ...s, [key]: undefined }));
            setErrors((e) => ({ ...e, [key]: undefined }));
        }
        if (touched[key] || (key === 'password' && touched.confirm)) setErrors(validate(next));
    };
    const field = (key) => ({
        value: values[key],
        onChange: (e) => update(key, e.target.value),
        onBlur: () => { setTouched((s) => ({ ...s, [key]: true })); if (values[key]) setErrors(validate(values)); },
        error: touched[key] ? errors[key] : undefined,
        valid: touched[key] && !errors[key] && !!values[key],
        shake,
    });

    const stepErrors = (i) => {
        const all = validate(values);
        return STEP_FIELDS[i].filter((k) => all[k]);
    };

    // Asks the backend whether the phone/email are free, so a taken number is caught on
    // step 2 instead of after the password step. Any failure (old backend, offline) just skips it.
    const checkAvailability = async () => {
        setChecking(true);
        try {
            const { data } = await axiosClient.post('/auth/register/check', {
                phone_number: `+998${values.phone}`,
                ...(values.email.trim() && !google ? { email: values.email.trim() } : {}),
            });
            const found = {};
            if (data?.phone === 'taken') found.phone = t('pub.register.phoneTaken');
            if (data?.email === 'taken') found.email = t('pub.register.emailTaken');
            return found;
        } catch {
            return {};
        } finally {
            setChecking(false);
        }
    };

    const sendCode = async () => {
        setChecking(true);
        try {
            await axiosClient.post('/auth/phone/send-code', { phone_number: `+998${values.phone}` });
            setOtp((o) => ({ ...o, sentFor: values.phone, code: '', error: '', cooldown: 60 }));
            message.success(t('pub.phoneVerify.sent'));
        } catch (err) {
            const st = err?.response?.status;
            message.error(st === 429 ? t('pub.phoneVerify.wait') : registerErrorMessage(err, t));
        } finally {
            setChecking(false);
        }
    };

    const verifyCode = async () => {
        if (!/^\d{6}$/.test(otp.code)) { setOtp((o) => ({ ...o, error: t('pub.phoneVerify.wrong') })); return false; }
        setChecking(true);
        try {
            const { data } = await axiosClient.post('/auth/phone/verify', { phone_number: `+998${values.phone}`, code: otp.code });
            setOtp((o) => ({ ...o, verifiedFor: values.phone, token: data.phone_verification_token, error: '' }));
            return true;
        } catch {
            setOtp((o) => ({ ...o, error: t('pub.phoneVerify.wrong') }));
            return false;
        } finally {
            setChecking(false);
        }
    };

    const goNext = async () => {
        const bad = stepErrors(step);
        setErrors(validate(values));
        setTouched((s) => ({ ...s, ...Object.fromEntries(STEP_FIELDS[step].map((k) => [k, true])) }));
        if (bad.length) { setShake((n) => n + 1); return; }
        if (step === 1) {
            const found = await checkAvailability();
            if (Object.keys(found).length) {
                setServerErrors((s) => ({ ...s, ...found }));
                setErrors((e) => ({ ...e, ...found }));
                setShake((n) => n + 1);
                return;
            }
            if (otp.required && otp.verifiedFor !== values.phone) {
                if (otp.sentFor !== values.phone) { await sendCode(); return; }
                if (!(await verifyCode())) { setShake((n) => n + 1); return; }
            }
        }
        setDirection(1);
        setStep((s) => s + 1);
    };
    const goBack = () => { setDirection(-1); setStep((s) => Math.max(0, s - 1)); };
    const goTo = (i) => { setDirection(i < step ? -1 : 1); setStep(i); };
    const resetDraft = () => {
        clearDraft();
        setShowDraftNote(false);
        setValues((v) => ({
            ...v, institution_name: '', region: '', branches: '1',
            ...(google ? {} : { full_name: '', email: '' }), phone: '',
        }));
        setErrors({}); setTouched({}); setServerErrors({});
        setStep(0);
    };

    const connectGoogle = async () => {
        let token;
        try {
            token = await googleSignIn.getToken();
        } catch (err) {
            if (err?.code !== 'cancelled') message.error(t('pub.login.googleFailed'));
            return;
        }
        setGoogleLoading(true);
        try {
            // This Google account already has an account: just sign in
            const { user } = await googleLogin(token);
            message.info(t('pub.register.googleExists'));
            window.location.href = ROLE_HOME[user.role] || '/';
        } catch (err) {
            const detail = err?.response?.data?.detail;
            if (err?.response?.status === 404 && detail?.code === 'not_registered') {
                const next = { ...detail, token };
                setGoogle(next);
                setValues((v) => ({
                    ...v,
                    email: next.email,
                    full_name: v.full_name || `${next.first_name} ${next.last_name}`.trim(),
                }));
            } else {
                message.error(registerErrorMessage(err, t));
            }
        } finally {
            setGoogleLoading(false);
        }
    };

    const setType = (type) => setSearchParams((p) => { p.set('type', type); return p; }, { replace: true });
    // Tariff picked on the landing page (?type=&plan=&period=); schools and centres have their own tariffs
    const { plan, period } = readPlan(searchParams);
    const setPlan = (next) => setSearchParams((p) => { p.set('plan', next.plan); p.set('period', String(next.period)); return p; }, { replace: true });

    const onFinish = async () => {
        setLoading(true);
        mascot.setMood('think');
        try {
            const response = await axiosClient.post('/auth/register', {
                full_name: values.full_name.trim(),
                phone_number: `+998${values.phone}`,
                ...(values.email.trim() ? { email: values.email.trim().toLowerCase() } : {}),
                ...(values.password ? { password: values.password } : {}),
                ...(google ? { google_token: google.token } : {}),
                ...(otp.token && otp.verifiedFor === values.phone ? { phone_verification_token: otp.token } : {}),
                role: 'super_admin',
                institution_name: values.institution_name.trim().replace(/\s+/g, ' '),
                institution_type: instType,
                institution_id: null,
                region: values.region,
                branch_count: Number(values.branches),
            });

            saveSession(response.data);

            clearDraft();
            setDone(true);
            mascot.flash('happy', 6000);
        } catch (err) {
            const { field, message: msg } = parseRegisterError(err, t);
            if (field) {
                setServerErrors((s) => ({ ...s, [field]: msg }));
                setErrors((e) => ({ ...e, [field]: msg }));
                setTouched((s) => ({ ...s, [field]: true }));
                const target = stepOfField(field);
                if (target !== -1 && target !== step) goTo(target);
            } else {
                message.error(msg);
            }
            mascot.flash('oops', 2600);
            setShake((n) => n + 1);
        } finally {
            setLoading(false);
        }
    };

    const onSubmit = (e) => {
        e.preventDefault();
        if (step < STEP_FIELDS.length - 1) { goNext(); return; }
        const all = validate(values);
        setErrors(all);
        setTouched((s) => ({ ...s, ...Object.fromEntries(STEP_FIELDS[2].map((k) => [k, true])) }));
        const firstBad = STEP_FIELDS.findIndex((_, i) => STEP_FIELDS[i].some((k) => all[k]));
        if (firstBad !== -1) {
            setShake((n) => n + 1);
            if (firstBad < step) { setDirection(-1); setStep(firstBad); }
            return;
        }
        onFinish();
    };

    if (done) {
        return (
            <div className="reg-success" role="status">
                {!reduced && <Confetti />}
                <motion.div className="reg-success__icon"
                    initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.1 }}>
                    <PartyPopper size={40} strokeWidth={1.75} aria-hidden="true" />
                </motion.div>
                <h1>{t('pub.register.successTitle')} <span aria-hidden="true">🎉</span></h1>
                <p>{t('pub.register.successSub', { name: values.institution_name.trim() })}</p>

                <div className="reg-login-chip">
                    <KeyRound size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span>{t('pub.register.loginHint', { phone: `+998 ${formatUzPhone(values.phone)}` })}</span>
                </div>

                <div className="reg-next">
                    <p className="reg-next__title">{t('pub.register.nextTitle')}</p>
                    <ol>
                        {(t('pub.register.nextSteps', { returnObjects: true }) || []).map((item, i) => (
                            <motion.li key={item}
                                initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: 0.35 + i * 0.08, duration: 0.3 }}>
                                <span className="reg-next__num" aria-hidden="true">{i + 1}</span>{item}
                            </motion.li>
                        ))}
                    </ol>
                </div>

                <Button variant="primary" size="lg" block arrow onClick={() => { window.location.href = '/admin'; }}>
                    {t('pub.register.toPanel')}
                </Button>
            </div>
        );
    }

    const types = [
        { id: 'CENTER', icon: Building2, title: t('pub.register.typeCenter'), desc: t('pub.register.typeCenterDesc') },
        { id: 'SCHOOL', icon: School, title: t('pub.register.typeSchool'), desc: t('pub.register.typeSchoolDesc'), tone: 'violet' },
    ];
    const slide = {
        enter: (d) => ({ opacity: 0, x: d * 32 }),
        center: { opacity: 1, x: 0 },
        exit: (d) => ({ opacity: 0, x: d * -32 }),
    };

    return (
        <>
            <div className="auth-head">
                <h1 ref={headRef} tabIndex={-1} style={{ outline: 'none' }}>{t('pub.register.title')}</h1>
                <p>{t('pub.register.sub')}</p>
            </div>

            <div className="auth-note" role="note">
                <Info size={18} strokeWidth={1.75} aria-hidden="true" />
                <p>
                    {t('pub.register.ownerNote')}{' '}
                    <Link to="/login" className="ui-link">{t('pub.register.ownerNoteLink')}</Link>
                </p>
            </div>

            <PlanPicker type={instType} plan={plan} period={period} onChange={setPlan} />

            <div className="reg-types" role="radiogroup" aria-label={t('pub.register.typeLabel')}>
                {types.map((ty) => {
                    const selected = instType === ty.id;
                    return (
                        <button key={ty.id} type="button" role="radio" aria-checked={selected}
                            className={cx('reg-type', 'ui-chip-host', selected && 'is-selected')}
                            onClick={() => setType(ty.id)}>
                            <IconChip icon={ty.icon} tone={ty.tone} />
                            <span>
                                <span className="reg-type__title">{ty.title}</span>
                                <span className="reg-type__desc" style={{ display: 'block' }}>{ty.desc}</span>
                            </span>
                            <AnimatePresence>
                                {selected && (
                                    <motion.span className="reg-type__check" aria-hidden="true"
                                        initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
                                        transition={{ type: 'spring', stiffness: 500, damping: 26 }}>
                                        <Check size={14} strokeWidth={3} />
                                    </motion.span>
                                )}
                            </AnimatePresence>
                        </button>
                    );
                })}
            </div>

            {google ? (
                <div className="auth-note auth-note--google" role="status">
                    <GoogleIcon size={18} />
                    <p>{t('pub.register.googleLinked', { email: google.email })}</p>
                </div>
            ) : googleSignIn.enabled && (
                <Button variant="secondary" size="lg" block icon={GoogleIcon} onClick={connectGoogle} loading={googleLoading}>
                    {t('pub.register.googleFill')}
                </Button>
            )}

            <AnimatePresence initial={false}>
                {showDraftNote && (
                    <motion.div className="auth-note auth-note--draft" role="status"
                        initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0, marginBottom: 0 }}>
                        <History size={18} strokeWidth={1.75} aria-hidden="true" />
                        <p>{t('pub.register.draftRestored')}</p>
                        <button type="button" className="auth-note__action" onClick={resetDraft}>
                            {t('pub.register.draftClear')}
                        </button>
                    </motion.div>
                )}
            </AnimatePresence>

            <Stepper steps={steps} current={step} />

            <form className="auth-form" onSubmit={onSubmit} noValidate>
                <AnimatePresence mode="wait" custom={direction} initial={false}>
                    <motion.fieldset key={step} className="reg-step" custom={direction} variants={slide}
                        initial="enter" animate="center" exit="exit"
                        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                        style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
                        <legend className="sr-only">{steps[step]}</legend>

                        {step === 0 && (
                            <>
                                <TextField label={isSchool ? t('pub.register.schoolName') : t('pub.register.instName')}
                                    icon={isSchool ? School : Building2} placeholder={t('pub.register.instPlaceholder')}
                                    autoComplete="organization" {...field('institution_name')} />
                                <div className="reg-grid-2">
                                    <SelectField label={t('pub.register.region')} icon={MapPin} options={regions}
                                        placeholder={t('pub.register.regionPlaceholder')}
                                        {...field('region')} />
                                    <TextField label={t('pub.register.branches')} icon={GitBranch} type="number"
                                        inputMode="numeric" min={1} max={MAX_BRANCHES} {...field('branches')} />
                                </div>
                            </>
                        )}

                        {step === 1 && (
                            <>
                                <TextField label={t('pub.register.fullName')} icon={User} autoComplete="name"
                                    {...field('full_name')} />
                                <PhoneField label={t('pub.register.phone')} icon={Phone}
                                    {...field('phone')} onValue={(d) => update('phone', d)}
                                    valid={touched.phone && !errors.phone && values.phone.length === 9} />
                                <TextField label={t('pub.register.email')} optionalLabel={google ? undefined : t('pub.common.optional')}
                                    icon={Mail} type="email" inputMode="email" autoComplete="email" autoCapitalize="none"
                                    {...field('email')} readOnly={!!google} />
                                {otp.required && otp.sentFor === values.phone && otp.verifiedFor !== values.phone && (
                                    <div className="reg-otp">
                                        <p className="reg-hint">{t('pub.phoneVerify.hint', { phone: `+998 ${formatUzPhone(values.phone)}` })}</p>
                                        <TextField label={t('pub.phoneVerify.code')} icon={KeyRound} inputMode="numeric"
                                            autoComplete="one-time-code" maxLength={6} value={otp.code}
                                            onChange={(e) => setOtp((o) => ({ ...o, code: e.target.value.replace(/\D/g, '').slice(0, 6), error: '' }))}
                                            error={otp.error || undefined} shake={shake} />
                                        <button type="button" className="ui-link" disabled={otp.cooldown > 0 || checking} onClick={sendCode}>
                                            {otp.cooldown > 0 ? t('pub.phoneVerify.resendIn', { s: otp.cooldown }) : t('pub.phoneVerify.resend')}
                                        </button>
                                    </div>
                                )}
                                {otp.required && otp.verifiedFor === values.phone && (
                                    <p className="reg-hint"><Check size={14} strokeWidth={2.5} aria-hidden="true" /> {t('pub.phoneVerify.verified')}</p>
                                )}
                            </>
                        )}

                        {step === 2 && (
                            <>
                                <section className="reg-review" aria-label={t('pub.register.reviewTitle')}>
                                    <p className="reg-review__title">
                                        <CheckCircle2 size={16} strokeWidth={2} aria-hidden="true" /> {t('pub.register.reviewTitle')}
                                    </p>
                                    <div className="reg-review__row">
                                        <span className="reg-review__icon" aria-hidden="true">
                                            {isSchool ? <School size={18} strokeWidth={1.75} /> : <Building2 size={18} strokeWidth={1.75} />}
                                        </span>
                                        <span className="reg-review__text">
                                            <strong>{values.institution_name.trim()}</strong>
                                            <small>{values.region} · {t('pub.register.branches')}: {values.branches}</small>
                                        </span>
                                        <button type="button" className="reg-review__edit" onClick={() => goTo(0)}>
                                            <Pencil size={14} strokeWidth={2} aria-hidden="true" />
                                            <span>{t('pub.register.edit')}</span>
                                        </button>
                                    </div>
                                    <div className="reg-review__row">
                                        <span className="reg-review__icon" aria-hidden="true"><User size={18} strokeWidth={1.75} /></span>
                                        <span className="reg-review__text">
                                            <strong>{values.full_name.trim()}</strong>
                                            <small>+998 {formatUzPhone(values.phone)}{values.email.trim() ? ` · ${values.email.trim()}` : ''}</small>
                                        </span>
                                        <button type="button" className="reg-review__edit" onClick={() => goTo(1)}>
                                            <Pencil size={14} strokeWidth={2} aria-hidden="true" />
                                            <span>{t('pub.register.edit')}</span>
                                        </button>
                                    </div>
                                </section>
                                {google && <p className="reg-hint">{t('pub.register.googlePasswordOptional')}</p>}
                                <PasswordField label={t('pub.register.password')} icon={Lock} autoComplete="new-password"
                                    showStrength {...field('password')} />
                                <PasswordField label={t('pub.register.confirm')} icon={Lock} autoComplete="new-password"
                                    {...field('confirm')} />
                                <Checkbox checked={values.agreement}
                                    onChange={(v) => { update('agreement', v); setTouched((s) => ({ ...s, agreement: true })); }}
                                    error={touched.agreement ? errors.agreement : undefined}>
                                    {t('pub.register.agreePre')}{' '}
                                    <Link to="/terms-of-service" target="_blank" rel="noopener">
                                        {t('pub.register.agreeTerms')}<span className="sr-only"> {t('pub.common.newTab')}</span>
                                    </Link>{' '}
                                    {t('pub.register.agreeAnd')}{' '}
                                    <Link to="/privacy-policy" target="_blank" rel="noopener">
                                        {t('pub.register.agreePrivacy')}<span className="sr-only"> {t('pub.common.newTab')}</span>
                                    </Link>
                                    {t('pub.register.agreePost') ? ` ${t('pub.register.agreePost')}` : ''}
                                </Checkbox>
                            </>
                        )}
                    </motion.fieldset>
                </AnimatePresence>

                <div className="reg-actions">
                    {step > 0 && (
                        <Button variant="secondary" size="lg" icon={ArrowLeft} onClick={goBack} disabled={loading}>
                            {t('pub.register.back')}
                        </Button>
                    )}
                    {step < STEP_FIELDS.length - 1 ? (
                        <Button type="submit" variant="primary" size="lg" arrow loading={checking}
                            loadingText={t('pub.register.checking')}>
                            {t('pub.register.next')}
                        </Button>
                    ) : (
                        <Button type="submit" variant="primary" size="lg" arrow loading={loading}
                            loadingText={t('pub.register.submitting')}>
                            {isSchool ? t('pub.register.submitSchool') : t('pub.register.submit')}
                        </Button>
                    )}
                </div>
            </form>

            <p className="auth-foot">
                {t('pub.register.haveAccount')}
                <Link to="/login" className="ui-link">{t('pub.register.signIn')}</Link>
            </p>
        </>
    );
};

export default CenterRegistration;
