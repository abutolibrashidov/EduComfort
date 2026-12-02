import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { message } from "antd";
import { Info, Lock, Phone } from "lucide-react";
import { loginUser, decodeToken, ROLE_HOME } from "../api/auth";
import { clearSession } from "../api/session";
import Button from "../components/public/Button";
import { Checkbox, PasswordField, PhoneField } from "../components/public/Input";
import { useMascot } from "../components/mascots/MascotContext";

const REMEMBER_KEY = "remember_login";

// Turns an axios error into a message the user can act on, in the current language.
const loginErrorMessage = (err, t) => {
  const status = err?.response?.status;
  if (!err?.response) return t("pub.login.errNetwork");
  if (status === 401) return t("pub.login.errInvalid");
  if (status === 403) return t("pub.login.errInactive");
  if (status === 429) return t("pub.login.errTooMany");
  return t("pub.login.errServer");
};

// The remembered login is the 9 local digits of the phone (older saves may hold "+998...")
const readRemembered = () => {
  try {
    const digits = (localStorage.getItem(REMEMBER_KEY) || "").replace(/\D/g, "");
    return digits.length > 9 && digits.startsWith("998") ? digits.slice(3, 12) : digits.slice(0, 9);
  } catch { return ""; }
};

/*
 * Sign-in with phone + password, inside AuthLayout (same shell and card as registration).
 * Accounts are opened by the institution's administrator; there is no e-mail sign-in or self sign-up.
 */
const Login = () => {
  const { t } = useTranslation();
  const mascot = useMascot();
  const [phone, setPhone] = useState(readRemembered);
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(() => !!readRemembered());
  const [errors, setErrors] = useState({});
  const [shake, setShake] = useState(0);
  const [loading, setLoading] = useState(false);

  const validate = () => {
    const e = {};
    if (!phone) e.phone = t("pub.common.required");
    else if (phone.length < 9) e.phone = t("pub.login.phoneShort");
    if (!password) e.password = t("pub.common.required");
    else if (password.length < 6) e.password = t("pub.common.minChars", { n: 6 });
    return e;
  };

  const fail = () => {
    setShake((n) => n + 1);
    mascot.flash("oops", 2800);
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return fail();

    setLoading(true);
    mascot.setMood("think");
    try {
      const response = await loginUser(`+998${phone}`, password);
      const role = decodeToken(response?.access_token)?.role;
      if (!role) throw new Error("No role in token");
      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, phone);
        else localStorage.removeItem(REMEMBER_KEY);
      } catch { /* ignore */ }
      mascot.setMood("happy");
      // Hard redirect ensures global BrandingContext mounts and injects theme CSS correctly
      setTimeout(() => { window.location.href = ROLE_HOME[role] || "/"; }, 600);
    } catch (err) {
      message.error(loginErrorMessage(err, t));
      clearSession();
      fail();
      setLoading(false);
    }
  };

  // Edu goes back to idle when focus leaves the form
  const relax = (e) => {
    if (!e.currentTarget.contains(e.relatedTarget) && !loading) mascot.setMood("idle");
  };

  return (
    <>
      <div className="auth-head">
        <h1>{t("pub.login.formTitle")}</h1>
        <p>{t("pub.login.formSub")}</p>
      </div>

      <form className="auth-form" onSubmit={onSubmit} onBlur={relax} noValidate>
        <PhoneField
          name="phone"
          label={t("pub.login.userLabel")}
          icon={Phone}
          value={phone}
          onValue={(v) => {
            setPhone(v);
            mascot.setLook(v.length * 3);
            if (errors.phone) setErrors((s) => ({ ...s, phone: undefined }));
          }}
          onFocus={() => { mascot.setMood("watch"); mascot.setLook(phone.length * 3); }}
          error={errors.phone}
          shake={shake}
          autoComplete="username"
          disabled={loading}
        />

        <PasswordField
          name="password"
          label={t("pub.login.passwordLabel")}
          icon={Lock}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password) setErrors((s) => ({ ...s, password: undefined }));
          }}
          onFocus={() => mascot.setMood("hide")}
          onVisibleChange={(v) => mascot.setMood(v ? "peek" : "hide")}
          error={errors.password}
          shake={shake}
          autoComplete="current-password"
          disabled={loading}
        />

        <Checkbox checked={remember} onChange={setRemember}>
          {t("pub.login.remember")}
        </Checkbox>

        <Button type="submit" variant="primary" size="lg" block arrow loading={loading} loadingText={t("pub.login.submitting")}>
          {t("pub.login.submit")}
        </Button>
      </form>

      <div className="auth-note auth-note--warn" role="note">
        <Info size={18} strokeWidth={1.75} aria-hidden="true" />
        <p>{t("pub.login.adminNote")}</p>
      </div>

      <p className="auth-foot">
        {t("pub.login.noAccount")} <Link to="/register-center" className="ui-link">{t("pub.login.register")}</Link>
      </p>
    </>
  );
};

export default Login;
