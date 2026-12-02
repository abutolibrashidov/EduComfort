import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Drawer } from 'antd';
import { ChevronRight, Menu } from 'lucide-react';
import { motion } from 'framer-motion';

// Phone tab bar for the student panel. Colours come from the panel theme (light/dark + accent), see panel.css.
const MAX_VISIBLE = 5;

const StudentBottomNav = ({ menuItems = [] }) => {
    const { t } = useTranslation();
    const location = useLocation();
    const navigate = useNavigate();
    const [drawerVisible, setDrawerVisible] = useState(false);

    const isMoreNeeded = menuItems.length > MAX_VISIBLE;
    const visibleItems = isMoreNeeded ? menuItems.slice(0, MAX_VISIBLE - 1) : menuItems;
    const hiddenItems = isMoreNeeded ? menuItems.slice(MAX_VISIBLE - 1) : [];
    const isActiveKey = (key) => location.pathname === key || location.pathname.startsWith(`${key}/`);

    const barItems = isMoreNeeded
        ? [...visibleItems, { key: 'more_menu', icon: <Menu size={20} strokeWidth={1.9} />, label: t('menu.more', "Ko'proq") }]
        : visibleItems;

    const handleMenuClick = (key) => {
        if (key === 'more_menu') {
            setDrawerVisible(true);
        } else {
            navigate(key);
            setDrawerVisible(false);
        }
    };

    return (
        <>
            <nav className="pn-tabbar" aria-label={t('pub.panel.navigation', 'Navigation')}>
                {barItems.map((item) => {
                    const isActive = item.key === 'more_menu' ? hiddenItems.some((hi) => isActiveKey(hi.key)) : isActiveKey(item.key);
                    return (
                        <button key={item.key} type="button" onClick={() => handleMenuClick(item.key)}
                            className={`pn-tabbar__item${isActive ? ' is-active' : ''}`} aria-current={isActive ? 'page' : undefined}>
                            {isActive && (
                                <motion.span layoutId="bottomNavIndicator" className="pn-tabbar__indicator"
                                    transition={{ type: 'spring', stiffness: 300, damping: 30 }} />
                            )}
                            <span className="pn-tabbar__icon" aria-hidden="true">{item.icon}</span>
                            <span className="pn-tabbar__label">{item.label}</span>
                        </button>
                    );
                })}
            </nav>

            <Drawer
                title={t('menu.more', "Boshqa bo'limlar")}
                placement="bottom"
                onClose={() => setDrawerVisible(false)}
                open={drawerVisible}
                className="pn-tabbar-drawer"
                styles={{ body: { padding: 0 }, wrapper: { height: 'auto' } }}
            >
                <div className="pn-tabbar-drawer__list">
                    {hiddenItems.map((item) => {
                        const isActive = isActiveKey(item.key);
                        return (
                            <button key={item.key} type="button" onClick={() => handleMenuClick(item.key)}
                                className={`pn-tabbar-drawer__item${isActive ? ' is-active' : ''}`}>
                                <span className="pn-tabbar-drawer__icon" aria-hidden="true">{item.icon}</span>
                                <span className="pn-tabbar-drawer__label">{item.label}</span>
                                <ChevronRight size={16} aria-hidden="true" />
                            </button>
                        );
                    })}
                </div>
            </Drawer>
        </>
    );
};

export default StudentBottomNav;
