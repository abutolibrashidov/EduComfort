import React from 'react';
import EduLogo from './EduLogo';
import { useTheme } from './public/theme';

/*
 * The one EduComfort logo ("EDU" + "Comfort") for every page.
 * White on dark backgrounds (`onDark`, or the public site's dark theme), deep ink on light ones.
 */
const Logo = ({ size = 44, onDark = false, animate = false }) => {
    const { isDark } = useTheme();
    return <EduLogo size={size} dark={onDark || isDark} animate={animate} />;
};

export default Logo;
