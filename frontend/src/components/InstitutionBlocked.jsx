import React, { useEffect, useState } from "react";
import { Button, Modal, Result } from "antd";
import { LockOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { INSTITUTION_BLOCKED_EVENT } from "../api/axiosClient";
import { logout } from "../api/auth";

// Shown when the API answers 402: the institution's subscription is paused.
// The owner can still sign out; access returns once the platform records the payment.
export default function InstitutionBlocked() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(INSTITUTION_BLOCKED_EVENT, show);
    return () => window.removeEventListener(INSTITUTION_BLOCKED_EVENT, show);
  }, []);

  const signOut = () => {
    logout();
    setOpen(false);
    window.location.href = "/login";
  };

  return (
    <Modal open={open} closable={false} maskClosable={false} keyboard={false} footer={null} centered width={460}>
      <Result
        icon={<LockOutlined style={{ color: "#b45309" }} />}
        title={t("pub.blocked.title")}
        subTitle={
          <>
            {t("pub.blocked.body")}
            <br />
            <span style={{ display: "inline-block", marginTop: 8 }}>{t("pub.blocked.contact")}</span>
          </>
        }
        extra={<Button onClick={signOut}>{t("pub.blocked.logout")}</Button>}
      />
    </Modal>
  );
}
