import React from 'react';
import { Card, Typography } from 'antd';
import { useTranslation } from 'react-i18next';

const { Title, Paragraph } = Typography;

const Achievements = () => {
    const { t } = useTranslation();
    return (
        <div style={{ padding: '24px' }}>
            <Card>
                <Title level={2}>{t('achievements_title')}</Title>
                <Paragraph>{t('pub.common.soonToast')}</Paragraph>
            </Card>
        </div>
    );
};

export default Achievements;
