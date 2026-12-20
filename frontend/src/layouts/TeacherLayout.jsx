import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  BookOpen, CalendarDays, ClipboardCheck, FileText, FolderOpen, Gamepad2, LayoutDashboard, Megaphone,
  MessagesSquare, Sparkles, Star, Store, Trophy, UserRound, UsersRound, Wallet,
} from "lucide-react";
import { logout, getCurrentUser } from "../api/auth";
import { assetUrl } from "../api/config";
import { useBranding } from "../contexts/BrandingContext";
import PanelShell from "../components/panel/PanelShell";
import useUnreadCount from "../hooks/useUnreadCount";
import { EXAMS_ENABLED } from "../constants/features";

function TeacherLayout() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const currentUser = getCurrentUser();
  const { branding } = useBranding() || {};
  const isSchool = branding?.institution_type === "SCHOOL";
  const unread = useUnreadCount();

  const handleLogout = () => {
    sessionStorage.removeItem('impersonatedStudentId');
    sessionStorage.removeItem('impersonatedTeacherId');
    sessionStorage.removeItem('impersonatedStaffId');
    logout();
    navigate("/login");
  };

  const sections = [
    {
      items: [
        { key: "/teacher", icon: LayoutDashboard, label: t('menu.dashboard') },
        { key: "/teacher/ai", icon: Sparkles, label: t('pub.panel.ai.generator') },
      ],
    },
    {
      title: t('pub.panel.sections.teaching'),
      items: [
        ...(isSchool ? [
          { key: "/teacher/sinf-kundaligi", icon: ClipboardCheck, label: "Sinf kundaligi" },
        ] : [
          { key: "/teacher/groups", icon: UsersRound, label: t('menu.groups') },
          { key: "/teacher/attendance", icon: ClipboardCheck, label: t('menu.attendance') },
        ]),
        { key: "/teacher/planner", icon: CalendarDays, label: t('menu.planner') },
        ...(EXAMS_ENABLED ? [{ key: "/teacher/exams", icon: FileText, label: t('menu.exams') }] : []),
        { key: "/teacher/games", icon: Gamepad2, label: t('gm.host.menu') },
        { key: "/teacher/books", icon: BookOpen, label: t('menu.books') },
        { key: "/teacher/materials", icon: FolderOpen, label: t('menu.materials') },
      ],
    },
    {
      title: t('pub.panel.sections.communication'),
      items: [
        { key: "/teacher/chat", icon: MessagesSquare, label: t('menu.messages'), badge: unread },
        { key: "/teacher/announcements", icon: Megaphone, label: t('menu.announcements') },
        // Leaderboards are run per group: a school has classes instead
        ...(!isSchool ? [{ key: "/teacher/leaderboards", icon: Trophy, label: t("ui.common.reyting_va_liderlar_taxtasi") }] : []),
        { key: "/teacher/rating", icon: Star, label: t('menu.rating') },
      ],
    },
    {
      title: t('pub.panel.sections.account'),
      items: [
        { key: "/teacher/payments", icon: Wallet, label: t('menu.payments') },
        { key: "/teacher/marketplace", icon: Store, label: t('menu.marketplace') },
        { key: "/teacher/profile", icon: UserRound, label: t('menu.profile') },
      ],
    },
  ];

  // Phone tab bar: the everyday pages; "Menyu" opens the sidebar for the rest
  const tabs = [
    { key: "/teacher", label: t('pub.common.home') },
    ...(isSchool ? [{ key: "/teacher/sinf-kundaligi", label: "Kundalik" }] : [{ key: "/teacher/groups" }, { key: "/teacher/attendance" }]),
    { key: "/teacher/chat" },
    ...(isSchool ? [{ key: "/teacher/profile" }] : []),
  ];

  return (
    <PanelShell
      sections={sections}
      brand={{ name: branding?.brand_name || 'EduComfort', logoUrl: branding?.logo_url ? assetUrl(branding.logo_url) : null, institution: [branding?.name, currentUser?.branch_name].filter(Boolean).join(" · ") }}
      roleLabel={t('roles.teacher')}
      user={{ ...currentUser, avatarUrl: currentUser?.avatar ? assetUrl(currentUser.avatar) : null }}
      unread={unread}
      messagesPath="/teacher/chat"
      profilePath="/teacher/profile"
      onLogout={handleLogout}
      ai={{ kind: "assistant", fullPath: "/teacher/ai" }}
      fallbackTitle={t('menu.teacher_panel')}
      tabs={tabs}
    />
  );
}

export default TeacherLayout;
