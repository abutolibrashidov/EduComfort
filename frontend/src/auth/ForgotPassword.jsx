import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Building2, CheckCircle2, KeyRound, LifeBuoy, ShieldCheck, UserRound, UserRoundCog } from 'lucide-react';
import axiosClient from '../api/axiosClient';
import Button from '../components/public/Button';
import { PhoneField, TextField } from '../components/public/Input';
import { TelegramIcon } from '../components/public/BrandIcons';

/*
 * Two ways back in:
 *  - teachers, students and parents: their institution's administrator sets a new password;
 *  - institution leaders: a one-time link from the Telegram bot (their number must be the one on
 *    the leader account), or, when Telegram does not work, a request the platform owner reviews.
 * Nothing on this page tells whether a number is registered.
 */
const ForgotPassword = () => {
  const { t } = useTranslation();
  const [who, setWho] = useState('member');
  const [telegram, setTelegram] = useState(null);
  const [fallback, setFallback] = useState(false);
  const [form, setForm] = useState({ full_name: '', phone: '', institution_name: '', note: '' });
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState('');
  const steps = t('pub.forgot.steps', { returnObjects: true });
  const leaderSteps = t('pub.forgot.leader.steps', { returnObjects: true });

  useEffect(() => {
    if (who !== 'leader' || telegram) return;
    axiosClient.get('/auth/password-reset/telegram')
      .then(({ data }) => setTelegram(data))
      .catch(() => setTelegram({ enabled: false }));
  }, [who, telegram]);

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!form.full_name.trim()) found.full_name = t('pub.common.required');
    if (form.phone.length !== 9) found.phone = t('pub.forgot.leader.phoneInvalid');
    setErrors(found);
    if (Object.keys(found).length) return;
    setSending(true);
    setServerError('');
    try {
      await axiosClient.post('/auth/password-reset/request', {
        full_name: form.full_name.trim(),
        phone_number: `+998${form.phone}`,
        institution_name: form.institution_name.trim() || undefined,
        note: form.note.trim() || undefined,
      });
      setSent(true);
    } catch (err) {
      setServerError(err?.response?.status === 429 ? t('pub.forgot.leader.tooMany') : t('pub.login.errNetwork'));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="auth-head auth-head--center">
        <span className="auth-head__icon" aria-hidden="true"><KeyRound size={28} strokeWidth={1.75} /></span>
        <h1>{t('pub.forgot.title')}</h1>
        <p>{t('pub.forgot.chooseSub')}</p>
      </div>

      <div className="forgot-choice" role="radiogroup" aria-label={t('pub.forgot.chooseSub')}>
        {[
          { id: 'member', icon: UserRound, label: t('pub.forgot.member') },
          { id: 'leader', icon: Building2, label: t('pub.forgot.leaderChoice') },
        ].map(({ id, icon: Icon, label }) => (
          <button key={id} type="button" role="radio" aria-checked={who === id}
            className={`forgot-choice__btn${who === id ? ' is-active' : ''}`} onClick={() => { setWho(id); setFallback(false); }}>
            <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {who === 'member' && (
        <div className="forgot-card">
          <div className="forgot-card__head">
            <span className="forgot-card__icon" aria-hidden="true"><UserRoundCog size={20} strokeWidth={1.8} /></span>
            <strong>{t('pub.forgot.whoTitle')}</strong>
          </div>
          <ol className="forgot-card__steps">
            {Array.isArray(steps) && steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </div>
      )}

      {who === 'leader' && !fallback && (
        <div className="forgot-card">
          <div className="forgot-card__head">
            <span className="forgot-card__icon" aria-hidden="true"><TelegramIcon size={20} /></span>
            <strong>{t('pub.forgot.leader.title')}</strong>
          </div>
          <ol className="forgot-card__steps">
            {Array.isArray(leaderSteps) && leaderSteps.map((step) => <li key={step}>{step}</li>)}
          </ol>
          {telegram?.enabled ? (
            <Button variant="primary" size="lg" block href={telegram.url} target="_blank" rel="noopener noreferrer"
              icon={TelegramIcon} className="forgot-tg">
              {t('pub.forgot.leader.open')}
            </Button>
          ) : telegram && (
            <p className="forgot-card__off" role="note">{t('pub.forgot.leader.botOff')}</p>
          )}
          <button type="button" className="forgot-fallback" onClick={() => setFallback(true)}>
            <LifeBuoy size={16} aria-hidden="true" /> {t('pub.forgot.leader.noTelegram')}
          </button>
        </div>
      )}

      {who === 'leader' && fallback && (sent ? (
        <div className="auth-head auth-head--center" role="status">
          <span className="auth-head__icon is-success" aria-hidden="true"><CheckCircle2 size={28} strokeWidth={1.75} /></span>
          <h1>{t('pub.forgot.leader.sentTitle')}</h1>
          <p>{t('pub.forgot.leader.sentText')}</p>
        </div>
      ) : (
        <form className="auth-form forgot-card" onSubmit={submit} noValidate>
          <div className="forgot-card__head">
            <span className="forgot-card__icon" aria-hidden="true"><LifeBuoy size={20} strokeWidth={1.8} /></span>
            <strong>{t('pub.forgot.leader.requestTitle')}</strong>
          </div>
          <p className="forgot-card__text">{t('pub.forgot.leader.requestText')}</p>
          <TextField label={t('pub.forgot.leader.fullName')} icon={UserRound} autoComplete="name" value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })} error={errors.full_name} disabled={sending} />
          <PhoneField label={t('pub.forgot.leader.phone')} value={form.phone}
            onValue={(phone) => setForm({ ...form, phone })} error={errors.phone} disabled={sending} />
          <TextField label={t('pub.forgot.leader.institution')} icon={Building2} value={form.institution_name}
            optionalLabel={t('pub.forgot.leader.optional')}
            onChange={(e) => setForm({ ...form, institution_name: e.target.value })} disabled={sending} />
          <TextField label={t('pub.forgot.leader.note')} value={form.note} optionalLabel={t('pub.forgot.leader.optional')}
            onChange={(e) => setForm({ ...form, note: e.target.value })} disabled={sending} maxLength={1000} />
          {serverError && <p className="ui-field__error" role="alert">{serverError}</p>}
          <Button type="submit" variant="primary" size="lg" block loading={sending} arrow>{t('pub.forgot.leader.send')}</Button>
          <button type="button" className="forgot-fallback" onClick={() => setFallback(false)}>
            <ArrowLeft size={16} aria-hidden="true" /> {t('pub.forgot.leader.backToTelegram')}
          </button>
        </form>
      ))}

      <div className="auth-note" role="note">
        <ShieldCheck size={18} strokeWidth={1.75} aria-hidden="true" />
        <p>{t('pub.forgot.safety')}</p>
      </div>

      <Button variant="secondary" size="lg" block to="/login" icon={ArrowLeft} className="forgot-back">
        {t('pub.forgot.back')}
      </Button>
    </>
  );
};

export default ForgotPassword;
