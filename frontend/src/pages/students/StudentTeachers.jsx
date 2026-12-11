import React, { useEffect, useState } from 'react';
import { Card, Row, Col, Typography, Input, Avatar, Spin, Empty, Button, Tag, Space, message, Modal, Rate, Form } from 'antd';
import { SearchOutlined, UserOutlined, ArrowRightOutlined, TeamOutlined, PhoneOutlined, StarOutlined, MessageOutlined, CheckOutlined, UserAddOutlined } from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

const StudentTeachers = () => {
    const { t: tr } = useTranslation();
    const [teachers, setTeachers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchText, setSearchText] = useState('');
    const navigate = useNavigate();

    // Rating state
    const [ratingModalVisible, setRatingModalVisible] = useState(false);
    const [selectedTeacher, setSelectedTeacher] = useState(null);
    const [ratingValue, setRatingValue] = useState(0);
    const [ratingComment, setRatingComment] = useState("");
    const [submittingRating, setSubmittingRating] = useState(false);
    const [followingLoading, setFollowingLoading] = useState(false);

    useEffect(() => {
        const fetchData = async () => {
            try {
                const res = await axiosClient.get('/student/teachers');
                setTeachers(res.data);
            } catch (error) {
                console.error("Failed to load teachers", error);
                message.error(tr("ui.studentTeachers.oqituvchilarni_yuklashda_xatolik_yuz_berdi"));
            } finally {
                setLoading(false);
            }
        };
        fetchData();
    }, []);

    const filteredList = teachers.filter(t =>
        (t.first_name + ' ' + t.last_name).toLowerCase().includes(searchText.toLowerCase()) ||
        (t.phone && t.phone.toLowerCase().includes(searchText.toLowerCase()))
    );

    const handleRateClick = (teacher) => {
        setSelectedTeacher(teacher);
        setRatingValue(0);
        setRatingComment("");
        setRatingModalVisible(true);
    };

    const handleToggleFollow = async (teacherId) => {
        try {
            await axiosClient.post(`/feed/users/${teacherId}/follow`);
            setTeachers(prev => prev.map(t =>
                t.id === teacherId ? { ...t, is_following: !t.is_following } : t
            ));
            message.success(tr("ui.studentTeachers.muvaffaqiyatli"));
        } catch (error) {
            console.error("Follow error:", error);
            message.error(tr("ui.common.xatolik_yuz_berdi"));
        }
    };

    const submitRating = async () => {
        if (!ratingValue) {
            message.warning(tr("ui.studentTeachers.iltimos_bahoni_tanlang"));
            return;
        }

        setSubmittingRating(true);
        try {
            await axiosClient.post("/admin/users/rate-teacher", {
                teacher_id: selectedTeacher.id,
                rating: ratingValue,
                comment: ratingComment
            });
            message.success(tr("ui.studentTeachers.oqituvchiga_baho_berildi"));
            setRatingModalVisible(false);
            setSelectedTeacher(null);
        } catch (error) {
            console.error("Rating error:", error);
            message.error(tr("ui.studentTeachers.baho_berishda_xatolik_yuz_berdi"));
        } finally {
            setSubmittingRating(false);
        }
    };

    return (
        <div>
            <div style={{ marginBottom: 32 }}>
                <Title level={2}>{tr("ui.studentTeachers.mening_oqituvchilarim")}</Title>
                <Text type="secondary">{tr("ui.studentTeachers.oqituvchilaringizni_koring_va_ularning_dars")}</Text>
            </div>

            <Input
                size="large"
                placeholder={tr("ui.studentTeachers.ism_yoki_telefon_raqami_boyicha")}
                prefix={<SearchOutlined />}
                style={{ maxWidth: 400, marginBottom: 24, borderRadius: 8 }}
                onChange={e => setSearchText(e.target.value)}
            />

            {loading ? <div style={{ textAlign: 'center', padding: 50 }}><Spin size="large" /></div> : (
                <Row gutter={[24, 24]}>
                    {filteredList.length > 0 ? filteredList.map(teacher => (
                        <Col xs={24} sm={12} lg={8} key={teacher.id}>
                            <Card
                                className="hover-card"
                                bordered={false}
                                style={{ borderRadius: 16, overflow: 'hidden', height: '100%', textAlign: 'center', background: 'var(--pn-surface, #fff)' }}
                            >
                                <div
                                    onClick={() => navigate(`/profile/${teacher.id}`)}
                                    style={{ cursor: 'pointer' }}
                                >
                                    <Avatar
                                        size={100}
                                        src={teacher.avatar}
                                        icon={<UserOutlined />}
                                        style={{
                                            marginBottom: 16,
                                            border: '4px solid var(--pn-surface, #fff)',
                                            boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                                            background: 'linear-gradient(135deg, #4F46E5 0%, #8F88FF 100%)',
                                            color: '#fff'
                                        }}
                                    >
                                        {teacher.first_name?.[0]}
                                    </Avatar>
                                    <Title level={4} style={{ marginBottom: 4 }}>{teacher.first_name} {teacher.last_name}</Title>
                                </div>

                                <div style={{ margin: '12px 0' }}>
                                    <Text type="secondary">
                                        <PhoneOutlined style={{ marginRight: 8 }} />
                                        {teacher.phone || 'Noma\'lum'}
                                    </Text>
                                </div>

                                {/* Panel colour variables, so the stats box follows light/dark mode instead of staying white */}
                                {teacher.stats && (
                                    <div style={{ textAlign: 'left', background: 'var(--pn-surface-2, #f9fafb)', padding: '16px', borderRadius: '12px', marginBottom: '16px', border: '1px solid var(--pn-line, #f0f0f0)' }}>
                                        <Row justify="space-between" style={{ marginBottom: 8 }}>
                                            <Col><Text type="secondary"><StarOutlined style={{ color: '#faad14' }} /> {tr("ui.studentTeachers.reyting")}</Text></Col>
                                            <Col><Rate disabled defaultValue={teacher.stats.average_rating} style={{ fontSize: 12 }} /> <Text strong>{teacher.stats.average_rating}</Text></Col>
                                        </Row>
                                        <Row justify="space-between" style={{ marginBottom: 8 }}>
                                            <Col><Text type="secondary"><TeamOutlined /> {tr("ui.studentTeachers.guruhlar")}</Text></Col>
                                            <Col><Text strong>{teacher.stats.group_count}</Text></Col>
                                        </Row>
                                        <Row justify="space-between" style={{ marginBottom: 8 }}>
                                            <Col><Text type="secondary"><UserOutlined /> {tr("ui.studentTeachers.oquvchilar")}</Text></Col>
                                            <Col><Text strong>{teacher.stats.student_count}</Text></Col>
                                        </Row>
                                        {teacher.stats.subjects?.length > 0 && (
                                            <div style={{ marginTop: 8 }}>
                                                <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>{tr("ui.studentTeachers.fanlar")}</Text>
                                                {teacher.stats.subjects.map(sub => <Tag color="cyan" key={sub} style={{ borderRadius: 4 }}>{sub}</Tag>)}
                                            </div>
                                        )}
                                    </div>
                                )}

                                <Space direction="vertical" style={{ width: '100%' }} size="small">
                                    <Row gutter={8}>
                                        <Col span={12}>
                                            <Button
                                                block
                                                icon={<MessageOutlined />}
                                                onClick={() => navigate(`/student/chat?chatUser=${teacher.id}`)}
                                                style={{ borderRadius: 8 }}
                                            >
                                               {tr("ui.studentTeachers.xabar")}
                                            </Button>
                                        </Col>
                                        <Col span={12}>
                                            <Button
                                                block
                                                type={teacher.is_following ? "default" : "primary"}
                                                icon={teacher.is_following ? <CheckOutlined /> : <UserAddOutlined />}
                                                onClick={() => handleToggleFollow(teacher.id)}
                                                style={{ borderRadius: 8 }}
                                            >
                                                {teacher.is_following ? tr("ui.common.boglangan") : tr("ui.common.boglanish")}
                                            </Button>
                                        </Col>
                                    </Row>
                                    <Row gutter={8}>
                                        <Col span={12}>
                                            <Button
                                                type="link"
                                                icon={<StarOutlined />}
                                                block
                                                onClick={() => handleRateClick(teacher)}
                                            >
                                               {tr("ui.studentTeachers.baho_berish")}
                                            </Button>
                                        </Col>
                                        <Col span={12}>
                                            <Button
                                                type="link"
                                                icon={<ArrowRightOutlined />}
                                                block
                                                onClick={() => navigate(`/profile/${teacher.id}`)}
                                            >
                                               {tr("ui.studentTeachers.batafsil")}
                                            </Button>
                                        </Col>
                                    </Row>
                                </Space>
                            </Card>
                        </Col>
                    )) : <Empty description={tr("ui.studentTeachers.guruhlaringizda_oqituvchilar_topilmadi")} />}
                </Row>
            )}

            <Modal
                title={tr("ui.common.oqituvchini_baholash", { v0: selectedTeacher?.first_name, v1: selectedTeacher?.last_name })}
                open={ratingModalVisible}
                onOk={submitRating}
                confirmLoading={submittingRating}
                onCancel={() => setRatingModalVisible(false)}
                okText={tr("ui.common.yuborish")}
                cancelText={tr("ui.common.bekor_qilish")}
                centered
            >
                <div style={{ textAlign: 'center', padding: '20px 0' }}>
                    <Text>{tr("ui.studentTeachers.bahoni_tanlang_1_dan_5")}</Text>
                    <div style={{ margin: '15px 0' }}>
                        <Rate value={ratingValue} onChange={setRatingValue} style={{ fontSize: 36, color: '#faad14' }} />
                    </div>
                </div>

                <Form layout="vertical">
                    <Form.Item label={tr("ui.common.izoh_ixtiyoriy")}>
                        <TextArea
                            rows={4}
                            placeholder={tr("ui.studentTeachers.oqituvchi_haqida_oz_fikringizni_yozib")}
                            value={ratingComment}
                            onChange={(e) => setRatingComment(e.target.value)}
                        />
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
};

export default StudentTeachers;
