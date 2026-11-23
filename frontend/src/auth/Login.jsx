import React, { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { message } from "antd";
import { Building2, ExternalLink, GraduationCap, Info, KeyRound, LoaderCircle, Lock, Mail, Smartphone } from "lucide-react";
import { loginUser, decodeToken, ROLE_HOME } from "../api/auth";
import CodeLogin from "./CodeLogin";
import { googleLogin, useGoogleSignIn } from "../api/google";
import { startTelegramLogin, useTelegramSignIn, waitForTelegramLogin } from "../api/telegram";
import Button from "../components/public/Button";
import { Checkbox, PasswordField, TextField } from "../components/public/Input";
import { GoogleIcon, TelegramIcon } from "../components/public/BrandIcons";

const REMEMBER_KEY = "remember_login";
const METHOD_KEY = "learner_login_method";

const TelegramBrand = () => <span className="auth-telegram"><TelegramIcon size={18} /></span>;

// Turns an axios error into a message the user can act on, in the current language.
const loginErrorMessage = (err, t) => {
  const status = err?.response?.status;
  if (!err?.response) return t("pub.login.errNetwork");
  if (status === 401) return t("pub.login.errInvalid");
  if (status === 403) return t("pub.login.errInactive");
  if (status === 429) return t("pub.login.errTooMany");
  return t("pub.login.errServer");
};

const readRemembered = () => {
  try { return localStorage.getItem(REMEMBER_KEY) || ""; } catch { return ""; }
};

const Login = () => {
  const { t } = useTranslation();
  const [values, setValues] = useState(() => ({ login: readRemembered(), password: "" }));
  const [remember, setRemember] = useState(() => !!readRemembered());
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [shake, setShake] = useState(0);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isCodePanel = location.pathname === "/login-code";
  const switchPanel = (toCode) => navigate(toCode ? "/login-code" : "/login", { replace: true });
  const google = useGoogleSignIn();
  const telegramEnabled = useTelegramSignIn();
  // Active bot sign-in: { code, url } while waiting for the user to confirm in Telegram
  const [telegram, setTelegram] = useState(null);
  const [telegramLoading, setTelegramLoading] = useState(false);
  const telegramAbort = useRef(null);
  useEffect(() => () => telegramAbort.current?.abort(), []);

  const validate = (v) => {
    const e = {};
    if (!v.login.trim()) e.login = t("pub.common.required");
    else if (v.login.trim().length < 3) e.login = t("pub.common.minChars", { n: 3 });
    if (!v.password) e.password = t("pub.common.required");
    else if (v.password.length < 6) e.password = t("pub.common.minChars", { n: 6 });
    return e;
  };

  const set = (key) => (e) => {
    const next = { ...values, [key]: e.target.value };
    setValues(next);
    if (touched[key]) setErrors(validate(next));
  };
  const blur = (key) => () => {
    setTouched((s) => ({ ...s, [key]: true }));
    if (values[key]) setErrors(validate(values));
  };

  const handleLogin = async ({ login, password }) => {
    setLoading(true);
    try {
      const response = await loginUser(login, password);
      if (!response?.access_token) throw new Error("Invalid server response");
      const payload = decodeToken(response.access_token);
      if (!payload) throw new Error("Failed to decode token");
      const role = payload?.role;
      if (!role) throw new Error("No role in token");
      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, login);
        else localStorage.removeItem(REMEMBER_KEY);
      } catch { /* ignore */ }
      message.success(t('welcome_back', { name: payload.first_name || 'User' }));
      await new Promise(r => setTimeout(r, 100));
      // Hard redirect ensures global BrandingContext mounts and injects theme CSS correctly
      window.location.href = ROLE_HOME[role] || "/";
    } catch (err) {
      message.error(loginErrorMessage(err, t));
      localStorage.removeItem("sp_token");
      localStorage.removeItem("sp_user");
      setShake((n) => n + 1);
    } finally { setLoading(false); }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    const found = validate(values);
    setErrors(found);
    setTouched({ login: true, password: true });
    if (Object.keys(found).length) { setShake((n) => n + 1); return; }
    handleLogin({ login: values.login.trim(), password: values.password });
  };

  const soon = () => message.info(t("pub.common.soonToast"));

  const handleGoogle = async () => {
    if (!google.enabled) return soon();
    let token;
    try {
      token = await google.getToken();
    } catch (err) {
      if (err?.code !== "cancelled") message.error(t("pub.login.googleFailed"));
      return;
    }
    setGoogleLoading(true);
    try {
      const { user } = await googleLogin(token);
      message.success(t('welcome_back', { name: user.first_name || 'User' }));
      window.location.href = ROLE_HOME[user.role] || "/";
    } catch (err) {
      const detail = err?.response?.data?.detail;
      if (err?.response?.status === 404 && detail?.code === "not_registered") {
        // No account yet: owners can finish registration with this Google account
        message.info(t("pub.login.googleNotRegistered"));
        navigate("/register-center?type=CENTER", { state: { google: { ...detail, token } } });
      } else {
        message.error(loginErrorMessage(err, t));
      }
    } finally { setGoogleLoading(false); }
  };

  const cancelTelegram = () => {
    telegramAbort.current?.abort();
    setTelegram(null);
  };

  const handleTelegram = async () => {
    if (!telegramEnabled) return soon();
    // Open the tab inside the click handler so popup blockers allow it
    const tab = window.open("", "_blank");
    setTelegramLoading(true);
    let session;
    try {
      session = await startTelegramLogin();
    } catch (err) {
      tab?.close();
      message.error(err?.response ? t("pub.login.telegramFailed") : t("pub.login.errNetwork"));
      return;
    } finally { setTelegramLoading(false); }

    if (tab) tab.location.href = session.url;
    setTelegram(session);
    const ctrl = new AbortController();
    telegramAbort.current = ctrl;
    try {
      const { user } = await waitForTelegramLogin(session.nonce, ctrl.signal);
      message.success(t('welcome_back', { name: user.first_name || 'User' }));
      window.location.href = ROLE_HOME[user.role] || "/";
    } catch (err) {
      if (err?.code === "cancelled") return;
      setTelegram(null);
      if (err?.code === "not_registered") message.warning(t("pub.login.telegramNotRegistered"));
      else if (err?.code === "expired") message.info(t("pub.login.telegramExpired"));
      else message.error(loginErrorMessage(err, t));
    }
  };

  const loginOk = touched.login && !errors.login && values.login.trim().length >= 3;

  // Students and teachers can use their access code or, if they have one, phone + password
  const [learnerMethod, setLearnerMethod] = useState(() => {
    try { return localStorage.getItem(METHOD_KEY) === "password" ? "password" : "code"; } catch { return "code"; }
  });
  const pickMethod = (method) => {
    setLearnerMethod(method);
    try { localStorage.setItem(METHOD_KEY, method); } catch { /* ignore */ }
  };

  const passwordForm = (
    <form className="auth-form" onSubmit={onSubmit} noValidate>
      <TextField
        name="login"
        label={t("pub.login.loginLabel")}
        icon={Mail}
        value={values.login}
        onChange={set("login")}
        onBlur={blur("login")}
        error={touched.login && errors.login}
        valid={loginOk}
        shake={shake}
        hint={t("pub.login.loginHint")}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        disabled={loading}
      />
      <PasswordField
        name="password"
        label={t("pub.login.passwordLabel")}
        icon={Lock}
        value={values.password}
        onChange={set("password")}
        onBlur={blur("password")}
        error={touched.password && errors.password}
        shake={shake}
        autoComplete="current-password"
        disabled={loading}
      />

      <div className="auth-row">
        <Checkbox checked={remember} onChange={setRemember}>{t("pub.login.remember")}</Checkbox>
        <Link to="/forgot-password" className="ui-link">{t("pub.login.forgot")}</Link>
      </div>

      <Button type="submit" variant="primary" size="lg" block arrow loading={loading} loadingText={t("pub.login.submitting")}>
        {t("pub.login.submit")}
      </Button>
    </form>
  );

  const codeMode = isCodePanel && learnerMethod === "code";

  const methods = [
    { id: "code", icon: KeyRound, label: t("pub.login.methodCode") },
    { id: "password", icon: Smartphone, label: t("pub.login.methodPassword") },
  ];

  return (
    <>
      <div className="auth-head">
        <h1>
          {codeMode ? t("pub.login.codeTitle") : t("pub.login.title")}{" "}
          <span className="auth-head__wave" aria-hidden="true">👋</span>
        </h1>
        <p>{codeMode ? t("pub.login.codeSub") : t("pub.login.sub")}</p>
      </div>

      <div className="auth-portals" role="tablist" aria-label={t("pub.login.portalLabel")}>
        <button
          type="button"
          role="tab"
          aria-selected={!isCodePanel}
          className={`auth-portal${!isCodePanel ? " is-active" : ""}`}
          onClick={() => switchPanel(false)}
        >
          <span className="auth-portal__icon"><Building2 size={20} /></span>
          <span className="auth-portal__text">
            <strong>{t("pub.login.portalInstitution")}</strong>
            <small>{t("pub.login.portalInstitutionDesc")}</small>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isCodePanel}
          className={`auth-portal${isCodePanel ? " is-active" : ""}`}
          onClick={() => switchPanel(true)}
        >
          <span className="auth-portal__icon"><GraduationCap size={20} /></span>
          <span className="auth-portal__text">
            <strong>{t("pub.login.portalLearner")}</strong>
            <small>{t("pub.login.portalLearnerDesc")}</small>
          </span>
        </button>
      </div>

      {isCodePanel ? (
      <>
      <div className="auth-seg" role="radiogroup" aria-label={t("pub.login.methodLabel")}>
        {methods.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={learnerMethod === id}
            className={`auth-seg__opt${learnerMethod === id ? " is-active" : ""}`}
            onClick={() => pickMethod(id)}
          >
            <Icon size={16} strokeWidth={2} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {learnerMethod === "code" ? <CodeLogin /> : passwordForm}
      </>
      ) : (
      <>
      {passwordForm}

      <div className="auth-divider" role="separator">{t("pub.common.or")}</div>

      {telegram ? (
        <div className="auth-tg" role="status" aria-live="polite">
          <div className="auth-tg__head">
            <span className="auth-tg__icon"><TelegramIcon size={22} /></span>
            <div>
              <strong>{t("pub.login.telegramWaiting")}</strong>
              <p>{t("pub.login.telegramWaitingSub")}</p>
            </div>
          </div>
          <div className="auth-tg__code">
            <span>{t("pub.login.telegramCode")}</span>
            <b aria-label={telegram.code.split("").join(" ")}>
              {telegram.code.split("").map((d, i) => <i key={i}>{d}</i>)}
            </b>
          </div>
          <div className="auth-tg__status">
            <LoaderCircle className="ui-btn__spin" size={16} aria-hidden="true" />
            {t("pub.login.telegramPolling")}
          </div>
          <div className="auth-tg__actions">
            <Button variant="soft" href={telegram.url} target="_blank" rel="noopener noreferrer" iconRight={ExternalLink}>
              {t("pub.login.telegramOpen")}
            </Button>
            <Button variant="ghost" onClick={cancelTelegram}>{t("pub.login.telegramCancel")}</Button>
          </div>
        </div>
      ) : (
        <div className="auth-social">
          <Button variant="secondary" icon={GoogleIcon} onClick={handleGoogle} loading={googleLoading} disabled={loading || telegramLoading} aria-label={t("pub.login.google")}>Google</Button>
          <Button variant="secondary" icon={TelegramBrand} onClick={handleTelegram} loading={telegramLoading} disabled={loading || googleLoading} aria-label={t("pub.login.telegram")}>Telegram</Button>
        </div>
      )}

      <div className="auth-note" role="note">
        <Info size={18} strokeWidth={1.75} aria-hidden="true" />
        <p>{t("pub.login.memberNote")}</p>
      </div>
      </>
      )}

      <p className="auth-foot">
        {isCodePanel ? (
          <>
            {t("pub.login.institutionAccount")}{" "}
            <button type="button" className="ui-link auth-foot__link" onClick={() => switchPanel(false)}>
              {t("pub.login.switchToInstitution")}
            </button>
          </>
        ) : (
          <>
            {t("pub.login.noAccount")}{" "}
            <Link to="/register-center?type=CENTER" className="ui-link">{t("pub.login.register")}</Link>
          </>
        )}
      </p>
    </>
  );
};

export default Login;
