import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CreditCard, GitBranch, LayoutDashboard, MessagesSquare, UsersRound } from "lucide-react";
import { logout, getCurrentUser } from "../api/auth";
import { useBranding } from "../contexts/BrandingContext";
import { assetUrl } from "../api/config";
import PanelShell from "../components/panel/PanelShell";
import useUnreadCount from "../hooks/useUnreadCount";

export default function StaffLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = getCurrentUser();
  const { branding } = useBranding();
  const unread = useUnreadCount();

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const sections = [
    {
      items: [
        { key: "/staff", icon: LayoutDashboard, label: t("dashboard", "Dashboard") },
        { key: "/staff/branches", icon: GitBranch, label: t("ui.staffLayout.filiallar") },
        { key: "/staff/users", icon: UsersRound, label: t("ui.common.foydalanuvchilar") },
        { key: "/staff/payments", icon: CreditCard, label: t("ui.common.tolovlar") },
        { key: "/staff/messages", icon: MessagesSquare, label: t("ui.staffLayout.habarlar"), badge: unread },
      ],
    },
  ];

  // Phones: the main destinations in a bottom tab bar; "Menyu" opens the sidebar for the rest
  const tabs = [
    { key: "/staff", label: t("pub.common.home") },
    { key: "/staff/users" },
    { key: "/staff/payments" },
    { key: "/staff/messages" },
  ];

  return (
    <PanelShell
      sections={sections}
      tabs={tabs}
      brand={{ name: branding?.brand_name || "EduComfort", logoUrl: branding?.logo_url ? assetUrl(branding.logo_url) : null, institution: [branding?.name, user?.branch_name].filter(Boolean).join(" · ") }}
      roleLabel={t("ui.common.xodim")}
      user={{ ...user, avatarUrl: user?.avatar ? assetUrl(user.avatar) : null }}
      unread={unread}
      messagesPath="/staff/messages"
      profilePath="/staff/profile"
      onLogout={handleLogout}
    />
  );
}
