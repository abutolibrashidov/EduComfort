import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Card, Typography, Spin, Button, Descriptions, Result } from 'antd';
import axiosClient from '../../api/axiosClient';
import { assetUrl } from '../../api/config';
import { useTranslation } from 'react-i18next';

const { Title } = Typography;

/** Opened by the QR code on a leaderboard certificate: shows whether it was really issued, and to whom. */
const VerifyCertificate = () => {
    const { code } = useParams();
    const { t } = useTranslation();
    const [cert, setCert] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        axiosClient.get(`/public/certificates/${code}`)
            .then((res) => setCert(res.data))
            .catch(() => setCert(null))
            .finally(() => setLoading(false));
    }, [code]);

    if (loading) return <div style={{ textAlign: 'center', padding: 50 }}><Spin size="large" /></div>;

    return (
        <div style={{ padding: 16, maxWidth: 640, margin: '0 auto' }}>
            <Card style={{ borderRadius: 20, border: 'none', boxShadow: '0 10px 30px rgba(0,0,0,0.05)' }}>
                <Title level={5} type="secondary" style={{ textAlign: 'center', margin: 0 }}>{t("ui.verifyCertificate.title")}</Title>
                {cert?.valid ? (
                    <>
                        <Result status="success" title={t("ui.verifyCertificate.valid")} subTitle={t("ui.verifyCertificate.valid_desc")} style={{ padding: '16px 0' }} />
                        <Descriptions column={1} bordered size="middle">
                            <Descriptions.Item label={t("ui.verifyCertificate.student")}><b>{cert.student_name}</b></Descriptions.Item>
                            <Descriptions.Item label={t("ui.verifyCertificate.place")}>{t("ui.verifyCertificate.place_value", { rank: cert.rank })}</Descriptions.Item>
                            <Descriptions.Item label={t("ui.verifyCertificate.points")}>{cert.total_points}</Descriptions.Item>
                            {cert.group_name && <Descriptions.Item label={t("ui.verifyCertificate.group")}>{cert.group_name}</Descriptions.Item>}
                            {cert.institution_name && <Descriptions.Item label={t("ui.verifyCertificate.institution")}>{cert.institution_name}</Descriptions.Item>}
                            {cert.issued_at && <Descriptions.Item label={t("ui.verifyCertificate.issued")}>{new Date(cert.issued_at).toLocaleDateString('uz-UZ')}</Descriptions.Item>}
                        </Descriptions>
                        {cert.certificate_url && (
                            <div style={{ textAlign: 'center', marginTop: 20 }}>
                                <Button type="primary" href={assetUrl(cert.certificate_url)} target="_blank" rel="noopener noreferrer">
                                    {t("ui.verifyCertificate.open")}
                                </Button>
                            </div>
                        )}
                    </>
                ) : (
                    <Result status="error" title={t("ui.verifyCertificate.invalid")} subTitle={t("ui.verifyCertificate.invalid_desc")} />
                )}
            </Card>
        </div>
    );
};

export default VerifyCertificate;
