import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowLeftRight, BookOpen, Building2, CalendarRange, CreditCard, Eye, GitBranch, LayoutDashboard,
  Megaphone, MessagesSquare, ScrollText, Settings, ShoppingBag, UserRound, UsersRound, Wallet, Briefcase, PiggyBank,
  GraduationCap, ShieldCheck, UserCog, ReceiptText, CalendarDays, ClipboardCheck,
} from "lucide-react";
import { logout, getCurrentUser } from "../api/auth";
import { useBranding } from "../contexts/BrandingContext";
import { assetUrl } from "../api/config";
import PanelShell from "../components/panel/PanelShell";
import useUnreadCount from "../hooks/useUnreadCount";
import usePendingReceipts from "../hooks/usePendingReceipts";

export default function AdminLayout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = getCurrentUser();
  const { branding } = useBranding();
  const isSuperAdmin = user?.role === "super_admin" || user?.is_super_admin;
  const isParent = user?.role === "parent" || user?.role === "PARENT";
  const isSchool = branding?.institution_type === "SCHOOL";
  const unread = useUnreadCount();
  // Receipts parents sent to the Telegram bot (the finance roles that use this panel)
  const pendingReceipts = usePendingReceipts(!isParent && user?.role !== "school_registrar");
  const isImpersonating = !!localStorage.getItem("sp_platform_token");

  const handleExitAdminImpersonation = () => {
    const platformToken = localStorage.getItem("sp_platform_token");
    const platformUser = localStorage.getItem("sp_platform_user");
    if (platformToken) {
      localStorage.setItem("sp_token", platformToken);
      localStorage.removeItem("sp_platform_token");
      if (platformUser) {
        localStorage.setItem("sp_user", platformUser);
        localStorage.removeItem("sp_platform_user");
        try {
          const userObj = JSON.parse(platformUser);
          if (userObj.role === "platform_owner" || userObj.is_platform_admin) {
            window.location.href = "/platform/centers";
            return;
          }
        } catch (e) { }
      }
      window.location.href = "/admin";
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const parentSections = [
    {
      items: [
        { key: "/parent/dashboard", icon: LayoutDashboard, label: t("dashboard", "Boshqaruv Paneli") },
        { key: "/parent/messages", icon: MessagesSquare, label: t("messages", "Xabarlar"), badge: unread },
        { key: "/parent/profile", icon: UserRound, label: t("profile") },
      ],
    },
  ];

  const adminSections = [
    {
      items: [
        { key: "/admin", icon: LayoutDashboard, label: t("dashboard", "Boshqaruv Paneli") },
      ],
    },
    {
      title: t("pub.panel.sections.people"),
      items: [
        { key: "/admin/students", icon: GraduationCap, label: branding?.customTerms?.students || t("ui.common.oquvchilar") },
        { key: "/admin/teachers", icon: UsersRound, label: t("ui.common.oqituvchilar") },
        { key: "/admin/admins", icon: UserCog, label: t("ui.users.adminlar") },
        ...(isSuperAdmin ? [{ key: "/admin/super-admins", icon: ShieldCheck, label: t("ui.users.super_adminlar") }] : []),
        { key: isSchool ? "/admin/sinflar" : "/admin/groups", icon: Building2, label: branding?.customTerms?.groups || (isSchool ? t("ui.common.sinflar") : t("groups", "Guruhlar")) },
        ...(isSchool ? [
          { key: "/admin/choraklar", icon: CalendarRange, label: "Choraklar" },
          { key: "/admin/dars-jadvali", icon: CalendarDays, label: "Dars jadvali" },
          { key: "/admin/sinf-kundaligi", icon: ClipboardCheck, label: "Sinf kundaligi" },
          { key: "/admin/academic-years", icon: CalendarRange, label: t("ui.adminLayout.oquv_yillari") },
          { key: "/admin/promotions", icon: ArrowLeftRight, label: t("ui.adminLayout.sinf_kotarish") },
          { key: "/admin/school-staff", icon: Briefcase, label: t("ui.adminLayout.xodimlar") },
        ] : []),
        { key: "/admin/subjects", icon: BookOpen, label: t("subjects", "Fanlar") },
      ],
    },
    {
      title: t("pub.panel.sections.finance"),
      items: [
        { key: "/admin/payments", icon: CreditCard, label: t("payments", "To'lovlar") },
        ...(user?.role !== "school_registrar" ? [{ key: "/admin/receipts", icon: ReceiptText, label: t("ui.receipts.menu"), badge: pendingReceipts }] : []),
        { key: "/admin/finance", icon: PiggyBank, label: t("finance.title", "Moliya") },
        ...(!isSuperAdmin ? [{ key: "/admin/my-salary", icon: Wallet, label: t("finance.my_salary", "Mening maoshim") }] : []),
      ],
    },
    {
      title: t("pub.panel.sections.communication"),
      items: [
        { key: "/admin/messages", icon: MessagesSquare, label: t("messages", "Xabarlar"), badge: unread },
        { key: "/admin/announcements", icon: Megaphone, label: t("announcements", "E'lonlar") },
        { key: "/admin/marketplace", icon: ShoppingBag, label: "Edu Shop" },
      ],
    },
    ...(isSuperAdmin ? [{
      title: t("pub.panel.sections.settings"),
      items: [
        { key: "/admin/branches", icon: GitBranch, label: t("branches", "Filiallar") },
        { key: "/admin/settings/institution", icon: Settings, label: t("system_settings", "Tizim sozlamalari") },
        { key: "/admin/settings/billing", icon: Wallet, label: t("nav.billing_settings", "To'lov sozlamalari") },
        { key: "/admin/audit-log", icon: ScrollText, label: t("pub.audit.title") },
      ],
    }] : []),
  ];

  // Phones: the main destinations in a bottom tab bar; its "Menyu" button opens the sidebar for the rest
  const tabs = isParent
    ? [{ key: "/parent/dashboard", label: t("pub.common.home") }, { key: "/parent/messages" }, { key: "/parent/profile" }]
    : [{ key: "/admin", label: t("pub.common.home") }, { key: "/admin/students" }, { key: "/admin/payments" }, { key: "/admin/messages" }];

  const roleLabel = isParent ? t("roles.parent", "Ota-ona") : isSuperAdmin ? t("ui.common.super_admin") : t("ui.common.admin");

  return (
    <PanelShell
      sections={isParent ? parentSections : adminSections}
      brand={{ name: branding?.brand_name || 'EduComfort', logoUrl: branding?.logo_url ? assetUrl(branding.logo_url) : null, institution: branding?.name }}
      roleLabel={roleLabel}
      user={{ ...user, avatarUrl: user?.avatar ? assetUrl(user.avatar) : null }}
      unread={unread}
      messagesPath={isParent ? "/parent/messages" : "/admin/messages"}
      profilePath={isParent ? "/parent/profile" : "/admin/profile"}
      onLogout={handleLogout}
      fallbackTitle={t("admin_panel", "Boshqaruv Paneli")}
      tabs={tabs}
      actions={isImpersonating && (
        <button type="button" className="pn-exit" onClick={handleExitAdminImpersonation}>
          <Eye size={16} aria-hidden="true" />{t("pub.panel.exitView")}
        </button>
      )}
    />
  );
}
