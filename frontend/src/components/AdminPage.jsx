import React from 'react';

// ── Shared brand palette ──────────────────────────────────────────────────
export const B = {
    primary: '#0061f2',
    primary2: '#0041c2',
    teal: '#0891b2',
    deep: '#1e40af',
    navy: '#001b45',
    bg: '#f0f6ff',
    border: '#d0e4ff',
    shadow: '0 4px 16px rgba(0,97,242,0.12)',
};

// ── Role tag colors ───────────────────────────────────────────────────────
export const roleTagStyle = (role) => {
    const map = {
        super_admin: { bg: '#ede9fe', color: '#7c3aed', label: 'Super Admin' },
        admin: { bg: '#dbeafe', color: '#1e40af', label: 'Admin' },
        teacher: { bg: '#d1fae5', color: '#065f46', label: "O'qituvchi" },
        school_teacher: { bg: '#ccfbf1', color: '#0f766e', label: "Maktab o'qituvchisi" },
        institution_admin: { bg: '#dbeafe', color: '#1e40af', label: 'Admin' },
        school_owner: { bg: '#ede9fe', color: '#7c3aed', label: 'Maktab egasi' },
        school_principal: { bg: '#ede9fe', color: '#6d28d9', label: 'Direktor' },
        school_registrar: { bg: '#fef3c7', color: '#92400e', label: 'Kotib' },
        student: { bg: '#e0f2fe', color: '#0369a1', label: "O'quvchi" },
        staff: { bg: '#fef3c7', color: '#92400e', label: 'Xodim' },
        guest: { bg: '#f1f5f9', color: '#475569', label: 'Mehmon' },
    };
    return map[role] || { bg: '#f1f5f9', color: '#475569', label: role };
};

// ── Status tag configs ────────────────────────────────────────────────────
export const statusTagStyle = (status) => {
    const map = {
        active: { bg: '#d1fae5', color: '#065f46', label: 'Faol' },
        inactive: { bg: '#fee2e2', color: '#991b1b', label: 'Faol emas' },
        upcoming: { bg: '#fef3c7', color: '#92400e', label: 'Kutilayotgan' },
        completed: { bg: '#dbeafe', color: '#1e40af', label: 'Tugallangan' },
        cancelled: { bg: '#fee2e2', color: '#991b1b', label: 'Bekor' },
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
