import React, { useEffect, useState } from "react";
import { Card, Row, Col, Tag, Empty, Spin, Button, Descriptions, Grid } from "antd";
import {
  BookOutlined,
  UserOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  TeamOutlined,
  MessageOutlined,
} from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { getStudentCourses } from "../../services/users.service";
import PageHeader from "../../components/PageHeader";
import { useTranslation } from 'react-i18next';
import { formatDays, formatLevel, formatTimeRange } from "../../utils/format";

const StudentCourses = () => {
  const { t } = useTranslation();
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  useEffect(() => {
    const fetchCourses = async () => {
      try {
        const data = await getStudentCourses();
        setCourses(data);
      } catch (error) {
        console.error("Error fetching courses:", error);
      } finally {
        setLoading(false);
      }
    };
    fetchCourses();
  }, []);

  if (loading) {
    return (
      <div style={{ textAlign: "center", padding: "50px" }}>
        <Spin size="large" />
      </div>
    );
  }

  const getLevelColor = (level) => {
    const colors = {
      beginner: "green",
      elementary: "blue",
      pre_intermediate: "cyan",
      intermediate: "orange",
      upper_intermediate: "purple",
      advanced: "red",
    };
    return colors[level] || "default";
  };

  return (
    <div>
      <PageHeader
        title={t("ui.studentCourses.sarlavha")}
        subTitle={`You are enrolled in ${courses.length} course(s)`}
        extra={
          <Button
            type="primary"
            icon={<MessageOutlined />}
            onClick={() => navigate("/student/chat")}
          >
            {t("ui.studentCourses.guruh_chatlari")}
          </Button>
        }
      />

      {courses.length === 0 ? (
        <Card>
          <Empty
            description={t("ui.studentCourses.kurs_yoq")}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        </Card>
      ) : (
        <Row gutter={[16, 16]}>
          {courses.map((course) => (
            <Col xs={24} md={12} lg={8} key={course.id}>
              <Card
                hoverable
                title={
                  <div>
                    <BookOutlined style={{ marginRight: 8 }} />
                    {course.name}
                  </div>
                }
                extra={
                  <Tag color={getLevelColor(course.level)}>
                    {formatLevel(course.level)}
                  </Tag>
                }
                actions={[
                  <Button
                    type="link"
                    icon={<MessageOutlined />}
                    onClick={() => navigate("/student/chat")}
                  >
                    {t("ui.studentCourses.guruh_chatlari")}
                  </Button>,
                ]}
              >
                {/* Mobile: stacked info rows. Desktop: Descriptions */}
                {isMobile ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {[
                      { icon: <BookOutlined />, label: t("ui.common.fan"), value: course.subject_name },
                      { icon: <UserOutlined />, label: t("ui.common.oqituvchi"), value: course.teacher_name },
                      course.days_of_week && { icon: <CalendarOutlined />, label: t("ui.common.jadval"), value: formatDays(course.days_of_week) },
                      course.start_time && { icon: <ClockCircleOutlined />, label: t("ui.studentCourses.vaqt"), value: formatTimeRange(course.start_time, course.end_time) },
                      { icon: <TeamOutlined />, label: t("ui.common.oquvchilar"), value: `${course.current_students} / ${course.max_students}` },
                    ].filter(Boolean).map((item, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 13 }}>
                        <span style={{ color: 'var(--pn-indigo, #4F46E5)', flexShrink: 0, marginTop: 2 }}>{item.icon}</span>
                        <span style={{ color: 'var(--pn-muted, #5B6180)', flexShrink: 0, minWidth: 80 }}>{item.label}:</span>
                        <span style={{ color: 'var(--pn-text, #1B1E33)', wordBreak: 'normal', overflowWrap: 'break-word', flex: 1 }}>{item.value}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Descriptions column={1} size="small">
                    <Descriptions.Item label={<span><BookOutlined /> {t("ui.studentCourses.subject")}</span>}>
                      {course.subject_name}
                    </Descriptions.Item>
                    <Descriptions.Item label={<span><UserOutlined /> {t("ui.studentCourses.teacher")}</span>}>
                      {course.teacher_name}
                    </Descriptions.Item>
                    {course.days_of_week && (
                      <Descriptions.Item label={<span><CalendarOutlined /> Schedule</span>}>
                        {formatDays(course.days_of_week)}
                      </Descriptions.Item>
                    )}
                    {course.start_time && (
                      <Descriptions.Item label={<span><ClockCircleOutlined /> {t("ui.studentCourses.time")}</span>}>
                        {formatTimeRange(course.start_time, course.end_time)}
                      </Descriptions.Item>
                    )}
                    <Descriptions.Item label={<span><TeamOutlined /> {t("ui.studentCourses.students")}</span>}>
                      {course.current_students} / {course.max_students}
                    </Descriptions.Item>
                    {course.start_date && (
                      <Descriptions.Item label={t("ui.studentCourses.davomiylik")}>
                        {new Date(course.start_date).toLocaleDateString()} -{" "}
                        {new Date(course.end_date).toLocaleDateString()}
                      </Descriptions.Item>
                    )}
                  </Descriptions>
                )}
              </Card>
            </Col>
          ))}
        </Row>
      )}
    </div>
  );
};

export default StudentCourses;