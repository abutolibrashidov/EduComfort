/**
 * Branding Context
 * Provides institution branding (logo, colors, name) throughout the application
 */
import React, { createContext, useContext, useState, useEffect } from 'react';
import institutionService from '../services/institutionService';
import i18n from '../i18n';

const BrandingContext = createContext();

// Getters so the labels follow the current language
function makeTerms(isSchool) {
    return {
        get groups() { return i18n.t(isSchool ? "ui.common.sinf" : "ui.common.guruhlar"); },
        get teacher() { return i18n.t("ui.common.oqituvchi"); },
        get students() { return i18n.t("ui.common.oquvchilar"); },
    };
}

// Default EduComfort branding
const DEFAULT_BRANDING = {
    name: 'EduComfort',
    brand_name: 'EduComfort',
    logo_url: '/logo.jpg', // Updated to local asset
    primary_color: '#0050b3', // Deep Blue
    secondary_color: '#52c41a', // Green
    subdomain: 'educomfort',
    institution_type: 'CENTER', // Default
    customTerms: makeTerms(false)
};

export const BrandingProvider = ({ children }) => {
    const [branding, setBranding] = useState(DEFAULT_BRANDING);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    const fetchBranding = async () => {
        try {
            setLoading(true);
            setError(null);

            // Only fetch if user is logged in
            const token = localStorage.getItem('sp_token');
            if (!token) {
                setBranding(DEFAULT_BRANDING);
                setLoading(false);
                return;
            }

            const data = await institutionService.getCurrentInstitution();
            // Set terms dynamically based on the tenant kind
            const isSchool = data.institution_type === 'SCHOOL';
            const customTerms = makeTerms(isSchool);

            const primary = data.primary_color || '#1890ff';

            setBranding({
                id: data.id,
                name: data.name,
                brand_name: data.brand_name || data.name,
                logo_url: data.logo_url,
                primary_color: primary,
                secondary_color: data.secondary_color || '#52c41a',
                subdomain: data.subdomain,
                institution_type: data.institution_type || 'CENTER',
                customTerms,
                contact_email: data.contact_email,
                contact_phone: data.contact_phone,
                address: data.address,
                description: data.description,
                subscription: data.subscription,
                payment_card_number: data.payment_card_number,
                payment_card_holder: data.payment_card_holder,
            });

            // GLOBALLY INJECT BRAND COLOR TO CSS VARIABLES
            document.documentElement.style.setProperty('--primary-color', primary);
        } catch (err) {
            console.error('Failed to fetch branding:', err);
            setError(err);
            // Use default branding on error
            setBranding(DEFAULT_BRANDING);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchBranding();
    }, []);

    const refreshBranding = () => {
        fetchBranding();
    };

    const value = {
        branding,
        loading,
        error,
        refreshBranding,
    };

    return (
        <BrandingContext.Provider value={value}>
            {children}
        </BrandingContext.Provider>
    );
};

export const useBranding = () => {
    const context = useContext(BrandingContext);
    if (!context) {
        throw new Error('useBranding must be used within a BrandingProvider');
    }
    return context;
};

export default BrandingContext;
