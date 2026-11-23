import React from 'react';
import { Select } from 'antd';
import { GlobalOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { LANGUAGES } from '../i18n';

const { Option } = Select;

/**
 * LanguageSwitcher Component
 * Allows users to switch between Uzbek, English, and Russian
 */
const LanguageSwitcher = ({ style }) => {
    const { i18n } = useTranslation();

    const handleLanguageChange = (langCode) => {
        i18n.changeLanguage(langCode);
        localStorage.setItem('language', langCode);
    };

    return (
        <Select
            value={i18n.language}
            onChange={handleLanguageChange}
            style={{ width: 150, ...style }}
            suffixIcon={<GlobalOutlined />}
        >
            {LANGUAGES.map(lang => (
                <Option key={lang.code} value={lang.code}>{lang.label}</Option>
            ))}
        </Select>
    );
};

export default LanguageSwitcher;
