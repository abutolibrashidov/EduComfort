import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, FileText, LayoutDashboard, MessagesSquare, ShoppingBag, Sparkles, UserRound, UsersRound } from 'lucide-react';
import { logout, getCurrentUser } from '../api/auth';
import { assetUrl } from '../api/config';
import { useBranding } from '../contexts/BrandingContext';
import PanelShell from '../components/panel/PanelShell';
import useUnreadCount from '../hooks/useUnreadCount';
import { EXAMS_ENABLED } from '../constants/features';

const StudentLayout = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const currentUser = getCurrentUser();
  const { branding } = useBranding() || {};
  const unread = useUnreadCount();

  const handleLogout = () => {
    sessionStorage.removeItem('impersonatedStudentId');
    sessionStorage.removeItem('impersonatedTeacherId');
    sessionStorage.removeItem('impersonatedStaffId');
    logout();
    navigate('/login');
  };

  const sections = [
    {
      items: [
        { key: '/student/dashboard', icon: LayoutDashboard, label: t('nav.dashboard') },
        { key: '/student/ai', icon: Sparkles, label: t('pub.panel.ai.tutor') },
      ],
    },
    {
      title: t('pub.panel.sections.learning'),
      items: [
        { key: '/student/courses', icon: BookOpen, label: t('menu.courses') },
        ...(EXAMS_ENABLED ? [{ key: '/student/exams', icon: FileText, label: t('menu.exams') }] : []),
        { key: '/student/teachers', icon: UsersRound, label: t('menu.teachers') },
      ],
    },
    {
      title: t('pub.panel.sections.account'),
      items: [
        { key: '/student/chat', icon: MessagesSquare, label: t('messages'), badge: unread },
        { key: '/student/marketplace', icon: ShoppingBag, label: 'Edu Shop' },
        { key: '/student/profile', icon: UserRound, label: t('profile') },
      ],
    },
  ];

  // Phones get a bottom tab bar with the main destinations; "Menyu" opens the sidebar for the rest
  // (the dashboard tab says "Bosh sahifa": "Boshqaruv paneli" does not fit a fifth of a phone screen)
  const tabs = [
    { key: '/student/dashboard', label: t('pub.common.home') },
    { key: '/student/courses' },
    { key: '/student/teachers' },
    { key: '/student/chat' },
  ];

  return (
    <PanelShell
      sections={sections}
      brand={{ name: branding?.brand_name || branding?.name || 'EduComfort', logoUrl: branding?.logo_url ? assetUrl(branding.logo_url) : null, institution: [branding?.name, currentUser?.branch_name].filter(Boolean).join(" · ") }}
      roleLabel={t('roles.student', t('ui.common.oquvchi'))}
      user={{ ...currentUser, avatarUrl: currentUser?.avatar ? assetUrl(currentUser.avatar) : null }}
      unread={unread}
      messagesPath="/student/chat"
      profilePath="/student/profile"
      onLogout={handleLogout}
      ai={{ fullPath: "/student/ai" }}
      tabs={tabs}
    />
  );
};

export default StudentLayout;
