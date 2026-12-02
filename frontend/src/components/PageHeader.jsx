import React from "react";
import { Row, Col, Typography, Space } from "antd";

// The "viewing as another user" banner lives in PanelShell, so every panel page shows it once.
export default function MyPageHeader({ title, subTitle, extra }) {
  return (
    <Row justify="space-between" align="middle" className="edu-page-header" style={{ marginBottom: 16 }}>
      <Col>
        <Space orientation="vertical" size={0}>
          <Typography.Title level={4} className="edu-page-header__title" style={{ margin: 0 }}>
            {title}
          </Typography.Title>
          {subTitle && (
            <Typography.Text type="secondary">{subTitle}</Typography.Text>
          )}
        </Space>
      </Col>
      {extra && <Col>{extra}</Col>}
    </Row>
  );
}
