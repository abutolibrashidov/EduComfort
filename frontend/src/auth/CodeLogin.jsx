import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { message } from "antd";
import { Hash, Lock, ShieldCheck } from "lucide-react";
import { codeLogin, decodeToken, ROLE_HOME } from "../api/auth";
import Button from "../components/public/Button";
import { PasswordField, TextField } from "../components/public/Input";
import { useMascot } from "../components/mascots/MascotContext";

const FIRST_LEN = 7;
const SECOND_LEN = 5;

export default function CodeLogin() {
  const { t } = useTranslation();
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [loading, setLoading] = useState(false);
  const [shake, setShake] = useState(0);
  const secondRef = useRef(null);
  const mascot = useMascot();

  const digits = (value, max) => value.replace(/\D/g, "").slice(0, max);

  const handleFirst = (event) => {
    const value = digits(event.target.value, FIRST_LEN + SECOND_LEN);
    setFirst(value.slice(0, FIRST_LEN));
    if (value.length > FIRST_LEN) {
      setSecond(value.slice(FIRST_LEN, FIRST_LEN + SECOND_LEN));
      secondRef.current?.focus();
    } else if (value.length === FIRST_LEN) {
      secondRef.current?.focus();
    }
  };

  const handleSecond = (event) => {
    setSecond(digits(event.target.value, SECOND_LEN));
  };

  // Calm Bars down once focus leaves the form (but not when it moves between its own controls)
  const relax = () => setTimeout(() => {
    if (!document.activeElement?.closest?.(".auth-form")) mascot.setMood("idle");
  }, 0);

  const onSubmit = async (event) => {
    event.preventDefault();
    const code = `${first}${second}`;
    if (code.length !== FIRST_LEN + SECOND_LEN) {
      message.warning(t("pub.login.codeIncomplete"));
      mascot.flash("oops", 1800);
      setShake((n) => n + 1);
      return;
    }

    setLoading(true);
    mascot.setMood("think");
    try {
      const res = await codeLogin(code);
      const payload = decodeToken(res.access_token);
      message.success(t("welcome_back", { name: payload?.first_name || "User" }));
      mascot.setMood("happy");
      await new Promise((r) => setTimeout(r, 900));
      window.location.href = ROLE_HOME[payload?.role] || "/";
    } catch (err) {
      const status = err?.response?.status;
      if (!err?.response) message.error(t("pub.login.errNetwork"));
      else if (status === 429) message.error(t("pub.login.errTooMany"));
      else if (status >= 500) message.error(t("pub.login.errServer"));
      else message.error(t("pub.login.codeInvalid"));
      setFirst("");
      setSecond("");
      mascot.flash("oops", 2600);
      setShake((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="auth-form code-form" onSubmit={onSubmit} onBlur={relax} noValidate>
      <div className={`code-stack${shake ? " is-shake" : ""}`} key={shake}>
        <TextField
          label={t("pub.login.codePart1")}
          icon={Hash}
          placeholder="1372359"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          maxLength={FIRST_LEN + SECOND_LEN}
          value={first}
          onChange={(e) => { handleFirst(e); mascot.setLook(e.target.value.length * 2); }}
          onFocus={() => { mascot.setMood("watch"); mascot.setLook(first.length * 2); }}
          disabled={loading}
          valid={first.length === FIRST_LEN}
        />

        <span className="code-stack__dash" aria-hidden="true" />

        <PasswordField
          ref={secondRef}
          label={t("pub.login.codePart2")}
          icon={Lock}
          placeholder="89043"
          inputMode="numeric"
          autoComplete="off"
          maxLength={SECOND_LEN}
          value={second}
          onChange={handleSecond}
          onFocus={() => mascot.setMood("hide")}
          onVisibleChange={(v) => mascot.setMood(v ? "peek" : "hide")}
          disabled={loading}
          valid={second.length === SECOND_LEN}
        />
      </div>

      <p className="code-hint">{t("pub.login.codeHint")}</p>

      <Button
        type="submit"
        variant="primary"
        size="lg"
        block
        arrow
        loading={loading}
        loadingText={t("pub.login.codeSubmitting")}
      >
        {t("pub.login.codeSubmit")}
      </Button>

      <div className="auth-note code-note" role="note">
        <ShieldCheck size={18} strokeWidth={1.75} aria-hidden="true" />
        <p>{t("pub.login.codeNote")}</p>
      </div>
    </form>
  );
}
