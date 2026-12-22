import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
    Activity, BarChart3, Building2, CreditCard, Globe2, KeyRound, LayoutDashboard, Mail, Megaphone,
    ReceiptText, School, ScrollText, Settings, ShieldCheck,
} from "lucide-react";
import { logout, getCurrentUser } from "../api/auth";
import PanelShell from "../components/panel/PanelShell";
import "../styles/owner.css";

export default function PlatformOwnerLayout() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const user = getCurrentUser();

    const handleLogout = () => {
        logout();
        navigate("/login", { replace: true });
    };

    const p = (key) => t(`pub.panel.platform.${key}`);
    const sections = [
        {
            items: [
                { key: "/platform", icon: LayoutDashboard, label: p("dashboard") },
                { key: "/platform/analytics", icon: BarChart3, label: p("analytics") },
            ],
        },
        {
            title: t("pub.panel.sections.platform"),
            items: [
                { key: "/platform/centers", icon: Building2, label: p("split.centers") },
                { key: "/platform/schools", icon: School, label: p("split.schools") },
                { key: "/platform/learners", icon: Globe2, label: p("learners") },
                { key: "/platform/waitlist", icon: Mail, label: p("waitlist") },
                { key: "/platform/reset-requests", icon: KeyRound, label: p("resetRequests.menu") },
                { key: "/platform/messaging", icon: Megaphone, label: p("broadcasts") },
            ],
        },
        {
            title: t("pub.panel.sections.finance"),
            items: [
                { key: "/platform/billing", icon: ReceiptText, label: p("billing") },
                { key: "/platform/subscriptions", icon: CreditCard, label: t("ui.platformOwnerLayout.obuna_tolovlar") },
            ],
        },
        {
            title: t("pub.panel.sections.settings"),
            items: [
                { key: "/platform/health", icon: Activity, label: p("health") },
                { key: "/platform/audit-log", icon: ScrollText, label: t("pub.audit.title") },
                { key: "/platform/settings", icon: Settings, label: p("settings") },
                { key: "/platform/profile", icon: ShieldCheck, label: p("profile") },
            ],
        },
    ];

    // Phones: the main destinations in a bottom tab bar; "Menyu" opens the sidebar for the rest
    const tabs = [
        { key: "/platform", label: t("pub.common.home") },
        { key: "/platform/centers" },
        { key: "/platform/schools" },
        { key: "/platform/analytics" },
    ];

    return (
        <PanelShell
            variant="owner"
            tabs={tabs}
            sections={sections}
            brand={{ name: "EduComfort" }}
            roleLabel={p("role")}
            user={user}
            profilePath="/platform/profile"
            onLogout={handleLogout}
        />
    );
}
