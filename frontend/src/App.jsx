import React, { Suspense, useEffect, useMemo } from 'react';
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { trackPageView } from './analytics';
import { BrandingProvider } from "./contexts/BrandingContext";
import { LanguageProvider } from "./contexts/LanguageContext";
import { ConfigProvider, Spin, theme as antdTheme } from 'antd';
import uzUZ from 'antd/locale/uz_UZ';
import ruRU from 'antd/locale/ru_RU';
import enUS from 'antd/locale/en_US';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import 'dayjs/locale/uz-latn';
import 'dayjs/locale/uz';
import 'dayjs/locale/ru';
import { accentFor, panelSurfaces, usePanelAppearance } from './components/panel/appearance';
import InstitutionBlocked from "./components/InstitutionBlocked";

// Auth
import RequireAuth from "./auth/RequireAuth";
import Login from "./auth/Login";
import ForgotPassword from "./auth/ForgotPassword";
import ResetPassword from "./auth/ResetPassword";
import Unauthorized from "./pages/Unauthorized";

// Layouts - Keep layouts static for better perceived performance, or lazy if large
import AdminLayout from "./layouts/AdminLayout";
import StudentLayout from "./layouts/StudentLayout";
import TeacherLayout from "./layouts/TeacherLayout";
import StaffLayout from "./layouts/StaffLayout";
import PublicLayout from "./layouts/PublicLayout";
import AuthLayout from "./layouts/AuthLayout";
import NotFound from "./pages/NotFound";
import LegalShell from "./pages/public/LegalShell";
import PlatformOwnerLayout from './layouts/PlatformOwnerLayout';

// Components
import ProtectedHome from "./components/ProtectedHome";

// PUBLIC PAGES
const LandingPage = React.lazy(() => import("./pages/public/LandingPage"));
const CenterRegistration = React.lazy(() => import('./pages/public/CenterRegistration'));
const ProfileSetup = React.lazy(() => import("./pages/public/ProfileSetup"));
const InstitutionProfile = React.lazy(() => import('./pages/public/InstitutionProfile'));
const PublicProfile = React.lazy(() => import('./pages/public/PublicProfile'));
const VerifyCertificate = React.lazy(() => import('./pages/public/VerifyCertificate'));
const PrivacyPolicyLazy = React.lazy(() => import("./pages/public/PrivacyPolicy"));
const TermsOfServiceLazy = React.lazy(() => import("./pages/public/TermsOfService"));

// PLATFORM OWNER PAGES
const TeacherAIGenerator = React.lazy(() => import("./pages/teachers/TeacherAIGenerator"));
const StudentAITutor = React.lazy(() => import("./pages/students/StudentAITutor"));
const PlatformDashboard = React.lazy(() => import('./pages/platform/PlatformDashboard'));
const AllInstitutions = React.lazy(() => import('./pages/platform/AllInstitutions'));
const AllLearners = React.lazy(() => import('./pages/platform/AllLearners'));
const SystemHealth = React.lazy(() => import('./pages/platform/SystemHealth'));
const PlatformAnalytics = React.lazy(() => import('./pages/platform/PlatformAnalytics'));
const ResetRequests = React.lazy(() => import('./pages/platform/ResetRequests'));
const PlatformSettings = React.lazy(() => import('./pages/platform/PlatformSettings'));
const PlatformProfile = React.lazy(() => import('./pages/platform/PlatformProfile'));
const BillingManagement = React.lazy(() => import('./pages/platform/BillingManagement'));
const PlatformSubscriptions = React.lazy(() => import('./pages/platform/PlatformSubscriptions'));
const PlatformMessaging = React.lazy(() => import('./pages/platform/PlatformMessaging'));
const Waitlist = React.lazy(() => import('./pages/platform/Waitlist'));

// ADMIN PAGES
const Dashboard = React.lazy(() => import("./pages/admin/Dashboard"));
const Users = React.lazy(() => import("./pages/admin/Users"));
const Groups = React.lazy(() => import("./pages/admin/Groups"));
const Sinflar = React.lazy(() => import("./pages/admin/Sinflar"));
const SinfPayments = React.lazy(() => import("./pages/admin/SinfPayments"));
const Choraklar = React.lazy(() => import("./pages/admin/Choraklar"));
const SinfKundaligi = React.lazy(() => import("./pages/admin/SinfKundaligi"));
const DarsJadvali = React.lazy(() => import("./pages/admin/DarsJadvali"));
const Branches = React.lazy(() => import("./pages/admin/Branches"));
const Payments = React.lazy(() => import("./pages/admin/Payments"));
const PaymentReceipts = React.lazy(() => import("./pages/admin/PaymentReceipts"));
const Messaging = React.lazy(() => import("./pages/admin/Messaging"));
const AdminProfile = React.lazy(() => import("./pages/admin/AdminProfile"));
const InstitutionSettings = React.lazy(() => import("./pages/admin/InstitutionSettings"));
const BillingSettings = React.lazy(() => import("./pages/admin/BillingSettings"));
const Subjects = React.lazy(() => import("./pages/admin/Subjects"));
const Marketplace = React.lazy(() => import("./pages/Marketplace"));
const AdminAnnouncements = React.lazy(() => import("./pages/admin/AdminAnnouncements"));
const AuditLog = React.lazy(() => import("./pages/admin/AuditLog"));
const AdminTeacherPayments = React.lazy(() => import("./pages/admin/AdminTeacherPayments"));
const FinanceManagement = React.lazy(() => import("./pages/admin/FinanceManagement"));
const RegistrarDashboard = React.lazy(() => import("./pages/admin/RegistrarDashboard"));
const FamilyDashboard = React.lazy(() => import("./pages/admin/FamilyDashboard"));
const AcademicYears = React.lazy(() => import("./pages/admin/AcademicYears"));
const GradeLevels = React.lazy(() => import("./pages/admin/GradeLevels"));
const SchoolStaff = React.lazy(() => import("./pages/admin/SchoolStaff"));

// STUDENT PAGES
const StudentDashboard = React.lazy(() => import("./pages/students/StudentDashboard"));
const CourseCatalog = React.lazy(() => import("./pages/students/CourseCatalog"));
const StudentCourses = React.lazy(() => import("./pages/students/StudentCourses"));
const StudentPayments = React.lazy(() => import("./pages/students/StudentPayments"));
const StudentChat = React.lazy(() => import("./pages/students/StudentChat"));
const StudentRating = React.lazy(() => import("./pages/students/StudentRating"));
const StudentProfile = React.lazy(() => import("./pages/students/StudentProfile"));
const StudentWorkbooks = React.lazy(() => import("./pages/students/StudentWorkbooks"));
const Achievements = React.lazy(() => import("./pages/students/Achievements"));
const WorkbookRunner = React.lazy(() => import("./pages/students/WorkbookRunner"));
const GamesHub = React.lazy(() => import('./pages/students/games/GamesHub'));
const SoloGame = React.lazy(() => import('./pages/students/games/SoloGame'));
const FriendsLobby = React.lazy(() => import('./pages/students/games/FriendsLobby'));
const GameRoom = React.lazy(() => import('./pages/students/games/GameRoom'));
const RankedGame = React.lazy(() => import('./pages/students/games/Ranked'));
const GameLeaderboard = React.lazy(() => import('./pages/students/games/GameLeaderboard'));
const JoinGame = React.lazy(() => import('./pages/students/games/JoinGame'));
const TeacherGameHost = React.lazy(() => import('./pages/teachers/TeacherGameHost'));
const NewsFeed = React.lazy(() => import('./pages/students/NewsFeed'));
const StudentInstitutions = React.lazy(() => import('./pages/students/StudentInstitutions'));
const StudentTeachers = React.lazy(() => import('./pages/students/StudentTeachers'));
const ExamDashboard = React.lazy(() => import('./pages/students/ExamDashboard'));
const ExamRunner = React.lazy(() => import('./pages/students/ExamRunner'));
const BookReader = React.lazy(() => import('./components/books/BookReader'));

// TEACHER PAGES
const TeacherDashboard = React.lazy(() => import("./pages/teachers/TeacherDashboard"));
const TeacherGroups = React.lazy(() => import("./pages/teachers/TeacherGroups"));
const TeacherPlanner = React.lazy(() => import("./pages/teachers/TeacherPlanner"));
const TeacherMaterials = React.lazy(() => import("./pages/teachers/TeacherMaterials"));
const TeacherAttendance = React.lazy(() => import("./pages/teachers/TeacherAttendance"));
const TeacherSchoolJournal = React.lazy(() => import("./pages/teachers/TeacherSchoolJournal"));
const TeacherBooks = React.lazy(() => import("./components/books/TeacherBooks"));
const TeacherCourses = React.lazy(() => import("./pages/teachers/TeacherCourses"));
const TeacherChat = React.lazy(() => import("./pages/teachers/TeacherChat"));
const TeacherAnnouncements = React.lazy(() => import("./pages/teachers/TeacherAnnouncements"));
const TeacherRating = React.lazy(() => import("./pages/teachers/TeacherRating"));
const TeacherProfile = React.lazy(() => import("./pages/teachers/TeacherProfile"));
const TeacherPayments = React.lazy(() => import("./pages/teachers/TeacherPayments"));
const TeacherWorkbooks = React.lazy(() => import("./pages/teachers/TeacherWorkbooks"));
const TeacherWorkbookDetail = React.lazy(() => import("./pages/teachers/TeacherWorkbookDetail"));
const TeacherExams = React.lazy(() => import("./pages/teachers/TeacherExams"));
const TeacherExamCreator = React.lazy(() => import("./pages/teachers/TeacherExamCreator"));
const TeacherExamDetails = React.lazy(() => import("./pages/teachers/TeacherExamDetails"));
const TeacherExamResults = React.lazy(() => import("./pages/teachers/TeacherExamResults"));
const TeacherGradebookExam = React.lazy(() => import("./pages/teachers/TeacherGradebookExam"));
const TeacherReviewPage = React.lazy(() => import("./pages/teacher/TeacherReviewPage"));
const TeacherLeaderboards = React.lazy(() => import("./pages/teachers/TeacherLeaderboards"));



// STAFF PAGES
const StaffDashboard = React.lazy(() => import("./pages/staff/StaffDashboard"));
const StaffBranches = React.lazy(() => import("./pages/staff/StaffBranches"));
const StaffUsers = React.lazy(() => import("./pages/staff/StaffUsers"));
const StaffMessaging = React.lazy(() => import("./pages/staff/StaffMessaging"));
const StaffProfile = React.lazy(() => import("./pages/staff/StaffProfile"));
const StaffPayments = React.lazy(() => import("./pages/staff/StaffPayments"));

// SHARED / PLACEHOLDERS
const ComingSoon = React.lazy(() => import("./pages/ComingSoon"));


import CookieConsent from "./components/common/CookieConsent";
import { EXAMS_ENABLED } from "./constants/features";

// Fires a GA4 page_view event on every route change
function RouteTracker() {
  const location = useLocation();
  useEffect(() => {
    trackPageView(location.pathname);
  }, [location.pathname]);
  return null;
}

// One antd theme for every panel: Manrope, soft radii, and the user's chosen mode + accent colour
const buildPanelTheme = ({ colors: picked, isDark }) => {
  const surfaces = panelSurfaces(picked, isDark);
  // Dark mode: a dark accent (navy) is lifted so buttons, tabs and links stay readable on dark surfaces
  const colors = accentFor(picked, isDark);
  // Inputs and selects: a clear border, a faintly tinted fill and readable placeholders
  const control = {
    borderRadius: 12,
    hoverBorderColor: colors.soft,
    activeBorderColor: colors.main,
    activeShadow: `0 0 0 3px ${colors.ring}`,
    ...(isDark ? {} : { colorBorder: "#C9CDDF", colorBgContainer: surfaces.surface2 }),
  };
  return {
    algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: colors.main,
      colorInfo: colors.main,
      // Links are text: on dark surfaces they use the light tint, never a dark blue on dark blue
      colorLink: isDark ? colors.soft : colors.main,
      colorSuccess: "#16A34A",
      colorWarning: "#F5A524",
      colorError: "#E5484D",
      fontFamily: "Manrope, Inter, system-ui, -apple-system, 'Segoe UI', sans-serif",
      borderRadius: 10,
      borderRadiusLG: 16,
      controlHeight: 42,
      controlHeightLG: 48,
      controlOutline: colors.ring,
      ...(isDark ? {
        colorBgBase: surfaces.bg,
        colorBgContainer: surfaces.surface,
        colorBgElevated: surfaces.elevated,
        colorBgLayout: surfaces.bg,
        colorBorder: "rgba(255, 255, 255, 0.12)",
        colorBorderSecondary: "rgba(255, 255, 255, 0.07)",
        // antd's dark default (25% white) is too faint to read in inputs and selects
        colorTextPlaceholder: "rgba(255, 255, 255, 0.5)",
      } : {
        colorText: "#1B1E33",
        colorTextSecondary: "#5B6180",
        colorTextPlaceholder: "#7D82A3",
        colorBorder: "#D9DBE8",
        colorBorderSecondary: "#E6E7F0",
        colorBgLayout: surfaces.bg,
        controlItemBgActive: colors.tint,
      }),
    },
    components: {
      Button: { fontWeight: 700, primaryShadow: "none", defaultShadow: "none", dangerShadow: "none" },
      Table: isDark ? { headerBg: surfaces.surface2 } : { headerBg: surfaces.surface2, headerColor: "#5B6180", rowHoverBg: colors.tint },
      Card: { headerFontSize: 15.5 },
      // Form controls: soft corners, accent hover/focus ring, roomy dropdown options
      Select: {
        ...control,
        activeOutlineColor: colors.ring,
        optionHeight: 38,
        optionPadding: "8px 12px",
        optionFontSize: 14,
        optionSelectedFontWeight: 700,
        ...(isDark ? {} : { optionSelectedBg: colors.tint, optionSelectedColor: colors.main, multipleItemBg: colors.tint, selectorBg: surfaces.surface2 }),
      },
      Input: control,
      InputNumber: control,
      DatePicker: control,
      Modal: { borderRadiusLG: 18 },
    },
  };
};

const ANTD_LOCALES = { uz: uzUZ, "uz-Latn": uzUZ, "uz-Cyrl": uzUZ, ru: ruRU, en: enUS };
const DAYJS_LOCALES = { uz: "uz-latn", "uz-Latn": "uz-latn", "uz-Cyrl": "uz", ru: "ru", en: "en" };

function App() {
  const appearance = usePanelAppearance();
  const { i18n } = useTranslation();
  // Month and weekday names in date pickers follow the interface language
  useEffect(() => { dayjs.locale(DAYJS_LOCALES[i18n.language] || "uz-latn"); }, [i18n.language]);
  // Dark mode belongs to the signed-in panels only; public pages keep their own palette
  const { pathname } = useLocation();
  const inPanel = /^\/(admin|parent|student|teacher|staff|platform)(\/|$)/.test(pathname);
  const colors = appearance.colors;
  const isDark = appearance.isDark && inPanel;
  const panelTheme = useMemo(() => buildPanelTheme({ colors, isDark }), [colors, isDark]);
  return (
    <ConfigProvider theme={panelTheme} locale={ANTD_LOCALES[i18n.language] || uzUZ}>
    <LanguageProvider>
      <BrandingProvider>
        <CookieConsent />
        <InstitutionBlocked />
        <RouteTracker />
        <Routes>
          {/* STANDALONE PUBLIC ROUTES - own layout/navbar */}
          <Route path="/" element={<LandingPage />} />

          {/* AUTH ROUTES - shared AuthLayout (Edu on the night stage + the form card) */}
          <Route path="/login-code" element={<Navigate to="/login" replace />} />
          {/* Accounts are opened by an administrator; the old learner waitlist now leads to institution sign-up */}
          <Route path="/register" element={<Navigate to="/register-center" replace />} />

          <Route element={<AuthLayout />}>
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/register-center" element={<CenterRegistration />} />
          </Route>

          {/* LEGAL - the landing page's header and footer */}
          <Route path="/privacy-policy" element={<LegalShell><PrivacyPolicyLazy /></LegalShell>} />
          <Route path="/terms-of-service" element={<LegalShell><TermsOfServiceLazy /></LegalShell>} />

          {/* OTHER PUBLIC ROUTES - Wrapped in PublicLayout */}
          <Route element={<PublicLayout />}>
            <Route path="/home" element={<ProtectedHome />} />
            <Route path="/profile-setup" element={<ProfileSetup />} />
            <Route path="/institutions/:id" element={<InstitutionProfile />} />
            <Route path="/profile/:id" element={<PublicProfile />} />
            <Route path="/verify/:code" element={<VerifyCertificate />} />
            <Route path="/unauthorized" element={<Unauthorized />} />
          </Route>

          {/* PLATFORM OWNER ROUTES - Only YOU can access */}
          <Route element={<RequireAuth allowedRoles={["platform_owner", "platform_admin"]} />}>
            <Route path="/platform" element={<PlatformOwnerLayout />}>
              <Route index element={<PlatformDashboard />} />
              <Route path="institutions" element={<Navigate to="/platform/centers" replace />} />
              <Route path="centers" element={<AllInstitutions key="centers" kind="CENTER" />} />
              <Route path="schools" element={<AllInstitutions key="schools" kind="SCHOOL" />} />
              <Route path="learners" element={<AllLearners />} />
              <Route path="waitlist" element={<Waitlist />} />
              <Route path="reset-requests" element={<ResetRequests />} />
              <Route path="health" element={<SystemHealth />} />
              <Route path="analytics" element={<PlatformAnalytics />} />
              <Route path="settings" element={<PlatformSettings />} />
              <Route path="profile" element={<PlatformProfile />} />
              <Route path="billing" element={<BillingManagement />} />
              <Route path="subscriptions" element={<PlatformSubscriptions />} />
              <Route path="messaging" element={<PlatformMessaging />} />
              <Route path="audit-log" element={<AuditLog />} />
              <Route path="*" element={<NotFound inPanel />} />
            </Route>
          </Route>

          {/* INSTITUTION SUPER ADMIN ROUTES - Institution owners */}
          <Route element={<RequireAuth allowedRoles={["admin", "super_admin", "institution_admin", "school_owner", "school_principal", "school_registrar"]} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="users" element={<Users />} />
              <Route path="students" element={<Users key="students" scope="students" />} />
              <Route path="teachers" element={<Users key="teachers" scope="teachers" />} />
              <Route path="admins" element={<Users key="admins" scope="admins" />} />
              <Route path="groups" element={<Groups />} />
              <Route path="sinflar" element={<Sinflar />} />
              <Route path="sinf-payments/:groupId" element={<SinfPayments />} />
              <Route path="choraklar" element={<Choraklar />} />
              <Route path="dars-jadvali" element={<DarsJadvali />} />
              <Route path="sinf-kundaligi" element={<SinfKundaligi />} />
              <Route path="subjects" element={<Subjects />} />
              <Route path="payments" element={<Payments />} />
              <Route path="receipts" element={<PaymentReceipts />} />
              <Route path="messages" element={<Messaging />} />
              <Route path="messages" element={<Messaging />} />
              <Route path="profile" element={<AdminProfile />} />
              <Route path="announcements" element={<AdminAnnouncements />} />
              <Route path="audit-log" element={<AuditLog />} />
              <Route path="teacher-payments" element={<AdminTeacherPayments />} />
              <Route path="finance" element={<FinanceManagement />} />
              <Route path="my-salary" element={<StaffPayments />} />
              <Route path="registrar" element={<RegistrarDashboard />} />
              <Route path="academic-years" element={<AcademicYears />} />
              <Route path="grade-levels" element={<GradeLevels />} />
              <Route path="promotions" element={<RegistrarDashboard />} />
              <Route path="school-staff" element={<SchoolStaff />} />

              {/* SUPER ADMIN ONLY ROUTES */}
              <Route element={<RequireAuth allowedRoles={["super_admin", "school_owner"]} />}>
                <Route path="super-admins" element={<Users key="superAdmins" scope="superAdmins" />} />
                <Route path="branches" element={<Branches />} />
                <Route path="marketplace" element={<Marketplace />} />
                <Route path="settings/institution" element={<InstitutionSettings />} />
                <Route path="settings/billing" element={<BillingSettings />} />
              </Route>
              <Route path="*" element={<NotFound inPanel />} />
            </Route>
          </Route>

          {/* PARENT ROUTES */}
          <Route element={<RequireAuth allowedRoles={["parent"]} />}>
            <Route path="/parent" element={<AdminLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<FamilyDashboard />} />
              <Route path="messages" element={<Messaging />} />
              <Route path="profile" element={<AdminProfile />} />
              <Route path="*" element={<NotFound inPanel />} />
            </Route>
          </Route>

          {/* STUDENT ROUTES */}
          <Route element={<RequireAuth allowedRoles={["student", "super_admin", "teacher"]} />}>
            <Route path="/student" element={<StudentLayout />}>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="feed" element={<NewsFeed />} />
              <Route path="dashboard" element={<StudentDashboard />} />
              <Route path="ai" element={<StudentAITutor />} />
              <Route path="catalog" element={<CourseCatalog />} />
              <Route path="institutions" element={<StudentInstitutions />} />
              <Route path="teachers" element={<StudentTeachers />} />
              <Route path="courses" element={<StudentCourses />} />
              <Route path="achievements" element={<Achievements />} />
              <Route path="payments" element={<StudentPayments />} />
              <Route path="chat" element={<StudentChat />} />
              <Route path="rating" element={<StudentRating />} />
              <Route path="profile" element={<StudentProfile />} />
              <Route path="workbooks" element={<StudentWorkbooks />} />
              <Route path="workbooks/:id" element={<WorkbookRunner />} />
              {EXAMS_ENABLED ? <>
                <Route path="exams" element={<ExamDashboard />} />
                <Route path="exams/:examId/runner" element={<ExamRunner />} />
              </> : <Route path="exams/*" element={<Navigate to="/student/dashboard" replace />} />}
              <Route path="books/:bookId/read" element={<BookReader />} />
              <Route path="games" element={<GamesHub />} />
              <Route path="games/play/:game" element={<SoloGame />} />
              <Route path="games/friends" element={<FriendsLobby />} />
              <Route path="games/room/:code" element={<GameRoom />} />
              <Route path="games/ranked" element={<RankedGame />} />
              <Route path="games/leaderboard" element={<GameLeaderboard />} />
              <Route path="games/join" element={<JoinGame />} />
              <Route path="*" element={<NotFound inPanel />} />
            </Route>
          </Route>

          {/* TEACHER ROUTES */}
          <Route element={<RequireAuth allowedRoles={["teacher", "school_teacher", "super_admin"]} />}>
            <Route path="/teacher" element={<TeacherLayout />}>
              <Route index element={<TeacherDashboard />} />
              <Route path="ai" element={<TeacherAIGenerator />} />
              <Route path="groups" element={<TeacherGroups />} />
              <Route path="courses" element={<TeacherCourses />} />


              <Route path="planner" element={<TeacherPlanner />} />
              {/* Exams are switched off for now (constants/features.js) */}
              {EXAMS_ENABLED ? <>
                <Route path="exams" element={<TeacherExams />} />
                <Route path="exams/create" element={<TeacherExamCreator />} />
                <Route path="exams/:id" element={<TeacherExamDetails />} />
                <Route path="exams/:id/preview" element={<ExamRunner />} />
                <Route path="exams/:id/results" element={<TeacherExamResults />} />
                <Route path="gradebook/exams/:examId" element={<TeacherGradebookExam />} />
              </> : <>
                <Route path="exams/*" element={<Navigate to="/teacher" replace />} />
                <Route path="gradebook/exams/*" element={<Navigate to="/teacher" replace />} />
              </>}
              <Route path="workbooks" element={<TeacherWorkbooks />} />
              <Route path="books" element={<TeacherBooks />} />
              <Route path="books/:bookId/review" element={<TeacherReviewPage />} />
              <Route path="workbooks/:id" element={<TeacherWorkbookDetail />} />
              <Route path="materials" element={<TeacherMaterials />} />
              <Route path="attendance" element={<TeacherAttendance />} />
              <Route path="sinf-kundaligi" element={<TeacherSchoolJournal />} />
              <Route path="payments" element={<TeacherPayments />} />
              <Route path="chat" element={<TeacherChat />} />
              <Route path="announcements" element={<TeacherAnnouncements />} />
              <Route path="rating" element={<TeacherRating />} />
              <Route path="games" element={<TeacherGameHost />} />
              <Route path="games/:code" element={<TeacherGameHost />} />
              <Route path="leaderboards" element={<TeacherLeaderboards />} />
              <Route path="profile" element={<TeacherProfile />} />
              <Route path="marketplace" element={<Marketplace />} />
              <Route path="*" element={<NotFound inPanel />} />
            </Route>
          </Route>

          {/* STAFF ROUTES */}
          <Route element={<RequireAuth allowedRoles={["staff", "super_admin"]} />}>
            <Route path="/staff" element={<StaffLayout />}>
              <Route index element={<StaffDashboard />} />
              <Route path="branches" element={<StaffBranches />} />
              <Route path="users" element={<StaffUsers />} />
              <Route path="messages" element={<StaffMessaging />} />
              <Route path="profile" element={<StaffProfile />} />
              <Route path="payments" element={<StaffPayments />} />
              <Route path="*" element={<NotFound inPanel />} />
            </Route>
          </Route>

          {/* Catch all */}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrandingProvider>
    </LanguageProvider>
    </ConfigProvider>
  );
}

export default App;