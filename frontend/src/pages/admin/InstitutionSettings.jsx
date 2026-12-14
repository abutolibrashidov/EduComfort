import React, { useState, useEffect } from 'react';
import axiosClient from '../../api/axiosClient';
import '../../styles/telegram.css';
import {
    Card,
    Form,
    Input,
    Button,
    Upload,
    message,
    Space,
    Divider,
    ColorPicker,
    Row,
    Col,
    Typography,
    Tag,
    Alert
} from 'antd';
import {
    UploadOutlined,
    SaveOutlined,
    SendOutlined,
} from '@ant-design/icons';
import { useBranding } from '../../contexts/BrandingContext';
import { useTranslation } from 'react-i18next';
import institutionService from '../../services/institutionService';
import { ASSET_BASE_URL } from '../../api/config';
import i18n, { intlLocale } from "../../i18n";

const { Title, Text } = Typography;
const { TextArea } = Input;

const fmtCard = (n) => String(n || '').replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 ');

export default function InstitutionSettings() {
    const { t } = useTranslation();
    const [form] = Form.useForm();
    const { branding, refreshBranding } = useBranding();
    const [loading, setLoading] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [logoPreview, setLogoPreview] = useState(null);
    const [primaryColor, setPrimaryColor] = useState('#4F46E5');
    const [secondaryColor, setSecondaryColor] = useState('#52c41a');
    // Parents' Telegram bot (username comes from the server once the token is set)
    const [bot, setBot] = useState(null);
    useEffect(() => {
        axiosClient.get('/telegram/info').then(({ data }) => setBot(data)).catch(() => setBot({ enabled: false }));
    }, []);
    const instLink = bot?.username && branding?.id ? `https://t.me/${bot.username}?start=inst_${branding.id}` : null;

    // ✅ FIX: Populate form whenever branding changes (initial load + after save).
    // form.setFieldsValue() updates existing fields but does NOT reset validation state.
    // Using it in useEffect means after refreshBranding() resolves, the form
    // immediately shows the saved values.
    useEffect(() => {
        if (branding) {
            form.setFieldsValue({
                name: branding.name,
                brand_name: branding.brand_name,
                contact_email: branding.contact_email,
                contact_phone: branding.contact_phone,
                address: branding.address,
                description: branding.description,
                payment_card_number: fmtCard(branding.payment_card_number),
                payment_card_holder: branding.payment_card_holder,
            });
            setPrimaryColor(branding.primary_color || '#4F46E5');
            setSecondaryColor(branding.secondary_color || '#52c41a');
            if (branding.logo_url) {
                setLogoPreview(`${ASSET_BASE_URL}${branding.logo_url}`);
            }
        }
    }, [branding, form]);

    const handleLogoUpload = async (file) => {
        setUploading(true);
        try {
            const response = await institutionService.uploadLogo(file);
            setLogoPreview(`${ASSET_BASE_URL}${response.logo_url}`);
            message.success(t("ui.institutionSettings.logo_yuklandi"));
            refreshBranding();
        } catch (error) {
            console.error('Logo upload error:', error);
            message.error(t("ui.institutionSettings.logo_yuklanmadi"));
        } finally {
            setUploading(false);
        }
        return false; // Prevent default upload behavior
    };

    const handleSave = async (values) => {
        setLoading(true);
        try {
            const data = {
                ...values,
                payment_card_number: values.payment_card_number ? values.payment_card_number.replace(/\s/g, '') : null,
                payment_card_holder: values.payment_card_holder || null,
                primary_color: typeof primaryColor === 'string'
                    ? primaryColor
                    : primaryColor?.toHexString?.() || '#4F46E5',
                secondary_color: typeof secondaryColor === 'string'
                    ? secondaryColor
                    : secondaryColor?.toHexString?.() || '#52c41a',
            };

            const updated = await institutionService.updateInstitution(data);

            // ✅ FIX: Immediately update form with the response data from the server.
            // This ensures the form reflects exactly what was persisted, not just
            // what the user typed (guards against server-side transformations).
            if (updated) {
                form.setFieldsValue({
                    name: updated.name,
                    brand_name: updated.brand_name,
                    contact_email: updated.contact_email,
                    contact_phone: updated.contact_phone,
                    address: updated.address,
                    description: updated.description,
                    payment_card_number: fmtCard(updated.payment_card_number),
                    payment_card_holder: updated.payment_card_holder,
                });
                if (updated.primary_color) setPrimaryColor(updated.primary_color);
                if (updated.secondary_color) setSecondaryColor(updated.secondary_color);
            }

            message.success(t("ui.institutionSettings.saqlandi"));

            // Also refresh context so sidebar/header branding updates
            refreshBranding();
        } catch (error) {
            console.error('Save error:', error);
            const detail = error?.response?.data?.detail;
            message.error(
                typeof detail === 'string' ? detail : t("ui.institutionSettings.saqlanmadi")
            );
        } finally {
            setLoading(false);
        }
    };

    const daysRemaining = branding?.subscription?.next_billing_date
        ? Math.ceil(
            (new Date(branding.subscription.next_billing_date) - new Date()) /
            (1000 * 60 * 60 * 24)
        )
        : null;

    return (
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
            <Title level={2}>{t("ui.institutionSettings.sarlavha")}</Title>
            <Text type="secondary">
                Manage your institution's branding, logo, and contact information
            </Text>

            <Divider />

            <Form
                form={form}
                layout="vertical"
                onFinish={handleSave}
                autoComplete="off"
            >
                <Row gutter={24}>
                    {/* Left Column */}
                    <Col xs={24} lg={12}>
                        <Card title={t("ui.institutionSettings.brending")} style={{ marginBottom: 24 }}>
                            {/* Logo Upload */}
                            <Form.Item label={t("ui.institutionSettings.logo")}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
                                    {logoPreview && (
                                        <div style={{
                                            padding: 20,
                                            border: '1px solid #d9d9d9',
                                            borderRadius: 8,
                                            textAlign: 'center',
                                            background: '#fafafa'
                                        }}>
                                            <img
                                                src={logoPreview}
                                                alt={t("ui.institutionSettings.logo_korinishi")}
                                                style={{ maxHeight: 120, maxWidth: '100%', objectFit: 'contain' }}
                                            />
                                        </div>
                                    )}
                                    <Upload
                                        beforeUpload={handleLogoUpload}
                                        showUploadList={false}
                                        accept="image/*"
                                    >
                                        <Button
                                            icon={<UploadOutlined />}
                                            loading={uploading}
                                            block
                                        >
                                            {logoPreview ? t("ui.institutionSettings.logoni_almashtirish") : t("ui.institutionSettings.logo_yuklash")}
                                        </Button>
                                    </Upload>
                                    <Text type="secondary" style={{ fontSize: 12 }}>
                                        Recommended: PNG or SVG, max 2MB
                                    </Text>
                                </div>
                            </Form.Item>

                            <Form.Item
                                label={t("ui.institutionSettings.nomi")}
                                name="name"
                                rules={[{ required: true, message: t("ui.institutionSettings.nom_kiriting") }]}
                            >
                                <Input placeholder={t("ui.institutionSettings.name_ph")} size="large" />
                            </Form.Item>

                            <Form.Item
                                label={t("ui.institutionSettings.brand_name")}
                                name="brand_name"
                                tooltip={t("ui.institutionSettings.nom_izoh")}
                            >
                                <Input placeholder={t("ui.institutionSettings.brand_ph")} size="large" />
                            </Form.Item>

                            <Row gutter={16}>
                                <Col span={12}>
                                    <Form.Item label={t("ui.institutionSettings.asosiy_rang")}>
                                        <ColorPicker
                                            value={primaryColor}
                                            onChange={(color) => setPrimaryColor(color.toHexString())}
                                            showText
                                            size="large"
                                            style={{ width: '100%' }}
                                        />
                                    </Form.Item>
                                </Col>
                                <Col span={12}>
                                    <Form.Item label={t("ui.institutionSettings.qoshimcha_rang")}>
                                        <ColorPicker
                                            value={secondaryColor}
                                            onChange={(color) => setSecondaryColor(color.toHexString())}
                                            showText
                                            size="large"
                                            style={{ width: '100%' }}
                                        />
                                    </Form.Item>
                                </Col>
                            </Row>
                        </Card>
                    </Col>

                    {/* Right Column */}
                    <Col xs={24} lg={12}>
                        <Card title={t("ui.institutionSettings.obuna_holati")} style={{ marginBottom: 24 }}>
                            <div style={{ textAlign: 'center', marginBottom: 16 }}>
                                <Title level={4} style={{ margin: 0, color: 'var(--pn-indigo, #4F46E5)' }}>
                                    {t("ui.institutionSettings.tarif", {
                                        plan: branding?.subscription?.plan
                                            ? t(`plan.${branding.subscription.plan.toLowerCase()}`, { defaultValue: branding.subscription.plan.toUpperCase() })
                                            : t("ui.billingSettings.no_plan"),
                                    })}
                                </Title>
                                {/* Without a subscription record the center's own state decides (a working center is active) */}
                                {(() => {
                                    const st = (branding?.subscription?.status || (branding?.is_active === false ? 'inactive' : 'active')).toLowerCase();
                                    return (
                                        <Tag color={st === 'active' ? 'success' : 'error'}>
                                            {st === 'active' ? t("ui.institutionSettings.status_active") : t(`ui.institutionSettings.status_${st}`, { defaultValue: t("ui.institutionSettings.nofaol") })}
                                        </Tag>
                                    );
                                })()}
                            </div>

                            {branding?.subscription?.next_billing_date && (
                                <div style={{ background: 'var(--pn-surface-2)', border: '1px solid var(--pn-line)', padding: 16, borderRadius: 8 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                                        <Text>{t("ui.institutionSettings.keyingi_tolov")}:</Text>
                                        <Text strong>
                                            {new Date(branding.subscription.next_billing_date).toLocaleDateString(intlLocale(i18n.language))}
                                        </Text>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <Text>{t("ui.institutionSettings.qolgan_kun")}:</Text>
                                        <Text strong type={daysRemaining < 7 ? 'danger' : 'success'}>
                                            {t("ui.institutionSettings.kun", { n: daysRemaining })}
                                        </Text>
                                    </div>
                                    <Divider style={{ margin: '12px 0' }} />
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                        <Text>{t("ui.institutionSettings.avto_uzaytirish")}:</Text>
                                        <Tag color={branding?.subscription?.auto_renew ? 'blue' : 'orange'}>
                                            {branding?.subscription?.auto_renew ? t("ui.institutionSettings.yoqilgan") : t("ui.institutionSettings.ochirilgan")}
                                        </Tag>
                                    </div>
                                </div>
                            )}
                        </Card>

                        <Card
                            title={<span><SendOutlined style={{ color: '#229ED9' }} /> {t("ui.institutionSettings.telegram_bot_ota_onalar_xabarnomasi")}</span>}
                            style={{ marginBottom: 24, border: '1px solid #229ED9' }}
                        >
                            {bot && !bot.enabled && (
                                <Alert type="warning" showIcon style={{ marginBottom: 16 }} title={t("ui.tgLink.bot_ulanmagan")} description={t("ui.tgLink.bot_ulanmagan_izoh")} />
                            )}
                            {bot?.enabled && (
                                <Text style={{ display: 'block', marginBottom: 12 }}>
                                    {t("ui.institutionSettings.bot_ishlayapti")} <a href={`https://t.me/${bot.username}`} target="_blank" rel="noopener noreferrer">@{bot.username}</a>
                                </Text>
                            )}

                            <Form.Item
                                label={t("ui.receipts.karta_raqami")}
                                name="payment_card_number"
                                tooltip={t("ui.receipts.karta_izoh")}
                                normalize={(v) => fmtCard(v).slice(0, 23)}
                                rules={[{ validator: (_, v) => (!v || /^\d{16,19}$/.test(String(v).replace(/\s/g, '')) ? Promise.resolve() : Promise.reject(new Error(t("ui.receipts.karta_xato")))) }]}
                            >
                                <Input size="large" inputMode="numeric" placeholder="8600 1234 5678 9012" autoComplete="off" />
                            </Form.Item>
                            <Form.Item label={t("ui.receipts.karta_egasi")} name="payment_card_holder">
                                <Input size="large" placeholder="ALIYEV ALI" maxLength={120} autoComplete="off" />
                            </Form.Item>

                            {instLink && (
                                <>
                                    <Text type="secondary" style={{ display: 'block', marginBottom: 6 }}>{t("ui.institutionSettings.ota_onalarni_botga_ulash_uchun")}</Text>
                                    <Space.Compact style={{ width: '100%' }}>
                                        <Input value={instLink} readOnly />
                                        <Button
                                            type="primary"
                                            onClick={() => {
                                                navigator.clipboard.writeText(instLink);
                                                message.success(t("ui.institutionSettings.nusxa_olindi"));
                                            }}
                                        >
                                            {t("ui.institutionSettings.nusxa_olish")}
                                        </Button>
                                    </Space.Compact>
                                    <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>{t("ui.institutionSettings.har_oquvchi_havolasi")}</Text>
                                </>
                            )}
                        </Card>

                        <Card title={t("ui.institutionSettings.aloqa")} style={{ marginBottom: 24 }}>
                            <Form.Item
                                label="Email"
                                name="contact_email"
                                rules={[{ type: 'email', message: t("ui.institutionSettings.email_xato") }]}
                            >
                                <Input placeholder="info@institution.com" size="large" />
                            </Form.Item>

                            <Form.Item label={t("ui.institutionSettings.telefon")} name="contact_phone">
                                <Input placeholder="+998 90 123 45 67" size="large" />
                            </Form.Item>

                            <Form.Item label={t("ui.institutionSettings.manzil")} name="address">
                                <TextArea
                                    placeholder={t("ui.institutionSettings.manzil_placeholder")}
                                    rows={3}
                                    size="large"
                                />
                            </Form.Item>

                            <Form.Item label={t("ui.institutionSettings.tavsif")} name="description">
                                <TextArea
                                    placeholder={t("ui.institutionSettings.tavsif_placeholder")}
                                    rows={4}
                                    size="large"
                                />
                            </Form.Item>
                        </Card>
                    </Col>
                </Row>

                <Card>
                    <Form.Item style={{ marginBottom: 0 }}>
                        <Button
                            type="primary"
                            htmlType="submit"
                            icon={<SaveOutlined />}
                            size="large"
                            loading={loading}
                            block
                        >
                            Save Settings
                        </Button>
                    </Form.Item>
                </Card>
            </Form>
        </div>
    );
}
