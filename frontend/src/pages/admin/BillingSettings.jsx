import React, { useState } from 'react';
import { Card, Button, message, Tabs, Alert, Space, Typography } from 'antd';
import { BankOutlined, ClockCircleOutlined, SafetyCertificateOutlined, CreditCardOutlined } from '@ant-design/icons';
import { useBranding } from '../../contexts/BrandingContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getCurrentUser } from '../../api/auth';
import axiosClient from '../../api/axiosClient';
import { useTranslation } from 'react-i18next';

const { Title, Text } = Typography;

const BillingSettings = () => {
    const { t: tr } = useTranslation();
    const { t } = useLanguage();
    const { branding } = useBranding();
    const [loading, setLoading] = useState(false);
    const [uzumLoading, setUzumLoading] = useState(false);
    const [plans, setPlans] = useState([]);
    const [plansLoading, setPlansLoading] = useState(true);

    React.useEffect(() => {
        const fetchPlans = async () => {
            try {
                const { data } = await axiosClient.get('/billing/plans');
                setPlans(data || []);
            } catch (err) {
                console.error("Failed to fetch plans:", err);
            } finally {
                setPlansLoading(false);
            }
        };
        fetchPlans();
    }, []);

    // A new center has no subscription record until the platform assigns a plan: say so plainly
    // instead of "plan.unknown" / "INACTIVE", and take the status from the center itself
    const currentPlanCode = branding?.subscription?.plan || '';
    const planInfo = plans.find(p => p.id === currentPlanCode.toLowerCase());
    const planLabel = currentPlanCode
        ? t(`plan.${currentPlanCode.toLowerCase()}`, { defaultValue: currentPlanCode.toUpperCase() })
        : tr("ui.billingSettings.no_plan");
    const statusCode = (branding?.subscription?.status || (branding?.is_active === false ? 'inactive' : 'active')).toLowerCase();
    const status = statusCode === 'active' ? tr("ui.institutionSettings.status_active") : tr("ui.institutionSettings.nofaol");
    const nextBilling = branding?.subscription?.next_billing_date
        ? new Date(branding.subscription.next_billing_date).toLocaleDateString()
        : '—';
    const monthlyPrice = branding?.subscription?.monthly_price || planInfo?.price || 0;

    const handleClickCheckout = async () => {
        try {
            setLoading(true);
            const user = getCurrentUser();
            if (!user || !user.institution_id) {
                message.error(t("ui.billingSettings.no_institution"));
                return;
            }

            const { data } = await axiosClient.post(`/billing/institutions/${user.institution_id}/create-click-link`);
            if (data.url) {
                window.location.href = data.url;
            } else {
                message.error(tr("ui.billingSettings.tolov_havolasini_yaratishda_xatolik"));
            }
        } catch (error) {
            console.error("Click xatosi:", error);
            message.error(error.response?.data?.detail || tr("ui.billingSettings.kutilmagan_xato_yuz_berdi"));
        } finally {
            setLoading(false);
        }
    };

    const handleUzumCheckout = async () => {
        try {
            setUzumLoading(true);
            const user = getCurrentUser();
            if (!user || !user.institution_id) {
                message.error(t("ui.billingSettings.no_institution"));
                return;
            }

            const { data } = await axiosClient.post(`/billing/institutions/${user.institution_id}/create-uzum-link`);
            if (data.url) {
                window.location.href = data.url;
            } else {
                message.error(tr("ui.billingSettings.uzum_tolov_havolasini_yaratishda_xatolik"));
            }
        } catch (error) {
            console.error("Uzum xatosi:", error);
            message.error(error.response?.data?.detail || tr("ui.billingSettings.kutilmagan_xato_yuz_berdi"));
        } finally {
            setUzumLoading(false);
        }
    };

    return (
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
            <h2>{t('nav.billing_settings') || t("ui.billingSettings.title")}</h2>

            <Tabs
                defaultActiveKey="1"
                items={[
                    {
                        key: '1',
                        label: t('billing.current_plan') || t("ui.billingSettings.current_plan"),
                        children: (
                            <Card>
                                <Alert
                                    title={tr("ui.billingSettings.joriy_obuna_rejangiz", { v0: planLabel })}
                                    description={tr("ui.billingSettings.holat_keyingi_tolov_sanasi", { v0: status, nextBilling })}
                                    type="info"
                                    showIcon
                                    style={{ marginBottom: 24 }}
                                />
                                <div style={{ marginBottom: 16 }}>
                                    <Alert
                                        title={tr("ui.billingSettings.avtomatlashtirilgan_tolovlar_vaqtinchalik_mavjud_emas")}
                                        description={tr("ui.billingSettings.click_va_uzum_orqali_avtomatik")}
                                        type="warning"
                                        showIcon
                                    />
                                </div>
                                <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                                    <Card title={t("ui.billingSettings.plan_details")} size="small" style={{ width: 350 }} loading={plansLoading}>
                                        <h3>{planLabel}</h3>
                                        <div style={{ marginBottom: 16 }}>
                                            <Title level={4} style={{ margin: 0 }}>
                                                {monthlyPrice.toLocaleString('uz')} <small>UZS/oy</small>
                                            </Title>
                                            {planInfo && (
                                                <Text type="secondary">
                                                    Max: {planInfo.student_limit} {tr("ui.common.oquvchi_2")}
                                                </Text>
                                            )}
                                        </div>
                                        <p><BankOutlined /> {tr("ui.billingSettings.boshqaruv_tizimi")}</p>
                                        <p><ClockCircleOutlined /> {tr("ui.billingSettings.24_7_qollab_quvvatlash")}</p>
                                        <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                            <Button
                                                type="primary"
                                                block
                                                size="large"
                                                icon={<SafetyCertificateOutlined />}
                                                loading={loading}
                                                onClick={handleClickCheckout}
                                                disabled
                                            >
                                               {tr("ui.billingSettings.click_tez_orada")}
                                            </Button>
                                            <Button
                                                type="primary"
                                                block
                                                size="large"
                                                icon={<CreditCardOutlined />}
                                                loading={uzumLoading}
                                                onClick={handleUzumCheckout}
                                                disabled
                                            >
                                               {tr("ui.billingSettings.uzum_bank_visa_tez_orada")}
                                            </Button>
                                            <Text type="secondary" style={{ fontSize: '12px', textAlign: 'center' }}>
                                               {tr("ui.billingSettings.avtomatik_tolovlar_tez_kunda_faollashadi")}
                                            </Text>
                                        </div>
                                    </Card>
                                </div>
                            </Card>
                        )
                    },
                    {
                        key: '2',
                        label: tr("ui.billingSettings.manual_tolov_p2p"),
                        children: (
                            <Card style={{ marginBottom: 24 }}>
                                <Alert
                                    title={tr("ui.billingSettings.qolda_tolov_qilish_boyicha_yoriqnoma")}
                                    description={
                                        <div>
                                            <p>{tr("ui.billingSettings.avtomatlashtirilgan_tolov_tizimlarida_muammo_bolsa")}</p>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: 10, marginBottom: 10 }}>
                                                <Card size="small" style={{ background: '#F5F6FA', border: '1px dashed #4F46E5', display: 'inline-block' }}>
                                                    <b style={{ fontSize: '18px', letterSpacing: '2px' }}>
                                                        {import.meta.env.VITE_ADMIN_CARD_NUMBER || '4916 9903 0734 0296'}
                                                    </b>
                                                </Card>
                                                <Button
                                                    icon={<CreditCardOutlined />}
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(import.meta.env.VITE_ADMIN_CARD_NUMBER || '4916 9903 0734 0296');
                                                        message.success(tr("ui.billingSettings.karta_raqami_nusxalandi"));
                                                    }}
                                                >
                                                   {tr("ui.billingSettings.nusxa_olish")}
                                                </Button>
                                            </div>
                                            <p>{tr("ui.billingSettings.tolovni_amalga_oshirgach_tolov_chekini")}</p>
                                            <p>
                                                <b>Telegram: </b>
                                                <a href={`https://t.me/${import.meta.env.VITE_ADMIN_TELEGRAM?.replace('@', '') || 'J_Korsh'}`} target="_blank" rel="noopener noreferrer">
                                                    {import.meta.env.VITE_ADMIN_TELEGRAM || '@J_Korsh'}
                                                </a>
                                            </p>
                                            <p>{tr("ui.billingSettings.asosnomani_tekshirgandan_song_obunangiz_tez")}</p>
                                        </div>
                                    }
                                    type="info"
                                    showIcon
                                />
                            </Card>
                        )
                    }
                ]}
            />
        </div>
    );
};

export default BillingSettings;
