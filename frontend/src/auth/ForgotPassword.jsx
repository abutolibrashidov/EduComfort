import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, KeyRound, ShieldCheck, UserRoundCog } from 'lucide-react';
import Button from '../components/public/Button';

/*
 * Passwords are reset by the institution's administrator (no e-mail, no self-service link),
 * so this page only explains whom to ask and leads back to sign-in.
 */
const ForgotPassword = () => {
  const { t } = useTranslation();
  const steps = t('pub.forgot.steps', { returnObjects: true });

  return (
    <>
      <div className="auth-head auth-head--center">
        <span className="auth-head__icon" aria-hidden="true"><KeyRound size={28} strokeWidth={1.75} /></span>
        <h1>{t('pub.forgot.title')}</h1>
        <p>{t('pub.forgot.sub')}</p>
      </div>

      <div className="forgot-card">
        <div className="forgot-card__head">
          <span className="forgot-card__icon" aria-hidden="true"><UserRoundCog size={20} strokeWidth={1.8} /></span>
          <strong>{t('pub.forgot.whoTitle')}</strong>
        </div>
        <ol className="forgot-card__steps">
          {Array.isArray(steps) && steps.map((step) => <li key={step}>{step}</li>)}
        </ol>
      </div>

      <div className="auth-note" role="note">
        <ShieldCheck size={18} strokeWidth={1.75} aria-hidden="true" />
        <p>{t('pub.forgot.safety')}</p>
      </div>

      <Button variant="primary" size="lg" block to="/login" icon={ArrowLeft} className="forgot-back">
        {t('pub.forgot.back')}
      </Button>
    </>
  );
};

export default ForgotPassword;
