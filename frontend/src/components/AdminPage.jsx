import React from 'react';
import i18n from '../i18n';

// ── Shared brand palette ──────────────────────────────────────────────────
export const B = {
    // The panel's accent colour (the one the user picked; lifted in dark mode so it stays readable)
    primary: 'var(--pn-indigo, #4F46E5)',
    // Plain hex for values that are stored or need a real colour (e.g. a subject's default colour)
    primaryHex: '#4F46E5',
    primary2: '#3F37C9',
    teal: '#0891b2',
    deep: '#1e40af',
    navy: '#001b45',
    bg: '#f0f6ff',
    border: '#d0e4ff',
    shadow: '0 4px 16px rgba(79, 70, 229,0.12)',
};

// ── Role tag colors ───────────────────────────────────────────────────────
export const roleTagStyle = (role) => {
    const map = {
        super_admin: { bg: '#ede9fe', color: '#7c3aed', get label() { return i18n.t("ui.common.super_admin"); } },
        admin: { bg: '#dbeafe', color: '#1e40af', get label() { return i18n.t("ui.common.admin"); } },
        teacher: { bg: '#d1fae5', color: '#065f46', get label() { return i18n.t("ui.common.oqituvchi"); } },
        school_teacher: { bg: '#ccfbf1', color: '#0f766e', get label() { return i18n.t("ui.common.maktab_oqituvchisi"); } },
        institution_admin: { bg: '#dbeafe', color: '#1e40af', get label() { return i18n.t("ui.common.admin"); } },
        school_owner: { bg: '#ede9fe', color: '#7c3aed', get label() { return i18n.t("ui.adminPage.maktab_egasi"); } },
        school_principal: { bg: '#ede9fe', color: '#6d28d9', get label() { return i18n.t("ui.adminPage.direktor"); } },
        school_registrar: { bg: '#fef3c7', color: '#92400e', get label() { return i18n.t("ui.adminPage.kotib"); } },
        student: { bg: '#e0f2fe', color: '#0369a1', get label() { return i18n.t("ui.common.oquvchi"); } },
        staff: { bg: '#fef3c7', color: '#92400e', get label() { return i18n.t("ui.common.xodim"); } },
        guest: { bg: '#f1f5f9', color: '#475569', get label() { return i18n.t("ui.common.mehmon"); } },
    };
    return map[role] || { bg: '#f1f5f9', color: '#475569', label: role };
};

// ── Status tag configs ────────────────────────────────────────────────────
export const statusTagStyle = (status) => {
    const map = {
        active: { bg: '#d1fae5', color: '#065f46', get label() { return i18n.t("ui.common.faol"); } },
        inactive: { bg: '#fee2e2', color: '#991b1b', get label() { return i18n.t("ui.common.faol_emas"); } },
        upcoming: { bg: '#fef3c7', color: '#92400e', get label() { return i18n.t("ui.common.kutilayotgan"); } },
        completed: { bg: '#dbeafe', color: '#1e40af', get label() { return i18n.t("ui.common.tugallangan"); } },
        cancelled: { bg: '#fee2e2', color: '#991b1b', get label() { return i18n.t("ui.common.bekor"); } },
    };
    return map[status] || { bg: '#f1f5f9', color: '#475569', label: status };
};

// ── Pill tag component ────────────────────────────────────────────────────
export const Pill = ({ bg, color, children, style = {} }) => (
    <span className="edu-pill" style={{
        display: 'inline-block',
        background: bg,
        color,
        fontWeight: 600,
        fontSize: 12,
        borderRadius: 20,
        padding: '2px 10px',
        ...style
    }}>
        {children}
    </span>
);

// ── Page header wrapper ───────────────────────────────────────────────────
export const AdminPage = ({ title, subtitle, extra, children }) => (
    <div className="admin-page">
        <div className="admin-page__head">
            <div className="admin-page__head-main">
                <div>
                    <div className="admin-page__title">{title}</div>
                    {subtitle && <div className="admin-page__subtitle">{subtitle}</div>}
                </div>
            </div>
            {extra && <div className="admin-page__actions">{extra}</div>}
        </div>
        <div className="admin-page__body">{children}</div>
    </div>
);

export default AdminPage;
