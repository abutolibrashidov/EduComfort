import React from "react";
import { Result, Button } from "antd";
import { BookOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";

import { useTranslation } from 'react-i18next';
const TeacherCourses = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div style={{ padding: "50px", background: "#fff", borderRadius: 8, textAlign: "center", minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Result
        icon={<BookOutlined style={{ color: "#4F46E5" }} />}
        title={t("ui.teacherCourses.title")}
        subTitle={t("ui.teacherCourses.soon")}
        extra={
          <Button type="primary" onClick={() => navigate("/teacher")}>
            Back to Dashboard
          </Button>
        }
      />
    </div>
  );
};

export default TeacherCourses;
