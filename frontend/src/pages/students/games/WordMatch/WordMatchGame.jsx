import React from 'react';
import { Card, Typography } from 'antd';
import { useParams } from 'react-router-dom';

import { useTranslation } from 'react-i18next';
const { Title, Paragraph } = Typography;

const WordMatchGame = () => {
    const { t } = useTranslation();
    const { levelId } = useParams();

    return (
        <div style={{ padding: '24px' }}>
            <Card>
                <Title level={2}>Word Match Game (Level {levelId})</Title>
                <Paragraph>{t("ui.wordMatchGame.soon")}</Paragraph>
            </Card>
        </div>
    );
};

export default WordMatchGame;
