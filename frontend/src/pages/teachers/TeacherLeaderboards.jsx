import React, { useState, useEffect } from 'react';
import {
    Typography, Card, Button, Table, Space, Tag, Modal, Form,
    Select, DatePicker, message, InputNumber, Row, Col, Avatar, Progress, Tooltip, Input
} from 'antd';
import {
    TrophyOutlined, PlusOutlined, StarOutlined,
    UserOutlined, CalendarOutlined, SafetyCertificateOutlined,
    GiftOutlined
} from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import PageHeader from '../../components/PageHeader';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';

const { Title, Text } = Typography;
const { Option } = Select;

const TeacherLeaderboards = () => {
    const { t } = useTranslation();
    const [activeTab, setActiveTab] = useState('active');
    const [groups, setGroups] = useState([]);
    const [selectedGroup, setSelectedGroup] = useState(null);
    const [activeEvent, setActiveEvent] = useState(null);
    const [rankings, setRankings] = useState([]);
    const [pastEvents, setPastEvents] = useState([]);
    const [loading, setLoading] = useState(false);

    // Modals
    const [createModalVisible, setCreateModalVisible] = useState(false);
    const [rateModalVisible, setRateModalVisible] = useState(false);
    const [selectedStudent, setSelectedStudent] = useState(null);

    const [createForm] = Form.useForm();
    const [rateForm] = Form.useForm();

    useEffect(() => {
        fetchGroups();
    }, []);

    useEffect(() => {
        if (selectedGroup) {
            fetchActiveEvent(selectedGroup);
        }
    }, [selectedGroup]);

    const fetchGroups = async () => {
        try {
            const response = await axiosClient.get('/teacher/groups');
            setGroups(response.data);
            if (response.data.length > 0) {
                setSelectedGroup(response.data[0].id);
            }
        } catch (error) {
            console.error('Error fetching groups:', error);
            message.error(t("ui.teacherLeaderboards.guruhlarni_yuklashda_xatolik_yuz_berdi"));
        }
    };

    const fetchActiveEvent = async (groupId) => {
        setLoading(true);
        try {
            const response = await axiosClient.get(`/leaderboards/events/active/${groupId}`);
            setActiveEvent(response.data.event);
            setRankings(response.data.rankings || []);
        } catch (error) {
            console.error('Error fetching event:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateEvent = async (values) => {
        try {
            await axiosClient.post('/leaderboards/events', {
                group_id: values.group_id,
                end_date: values.end_date.toISOString()
            });
            message.success(t("ui.teacherLeaderboards.reyting_taxtasi_muvaffaqiyatli_yaratildi"));
            setCreateModalVisible(false);
            createForm.resetFields();
            if (values.group_id === selectedGroup) {
                fetchActiveEvent(values.group_id);
            }
        } catch (error) {
            console.error('Error creating event:', error);
            message.error(t("ui.common.xatolik_yuz_berdi"));
        }
    };

    const handleRateStudent = async (values) => {
        if (!activeEvent) return;
        try {
            await axiosClient.post(`/leaderboards/events/${activeEvent.id}/rate`, {
                student_id: selectedStudent.student_id || selectedStudent.id,
                points: values.points,
                reason: values.reason
            });
            message.success(t("ui.teacherLeaderboards.ball_muvaffaqiyatli_qoshildi"));
            setRateModalVisible(false);
            rateForm.resetFields();
            fetchActiveEvent(selectedGroup);
        } catch (error) {
            console.error('Error rating student:', error);
            message.error(t("ui.common.xatolik_yuz_berdi"));
        }
    };

    const handleEndEvent = async () => {
        if (!activeEvent) return;
        Modal.confirm({
            title: t("ui.teacherLeaderboards.reytingni_yakunlaysizmi"),
            content: t("ui.teacherLeaderboards.reytingni_yakunlasangiz_goliblar_aniqlanadi_va"),
            okText: t("ui.teacherLeaderboards.yakunlash"),
            cancelText: t("ui.common.bekor_qilish"),
            onOk: async () => {
                try {
                    await axiosClient.post(`/leaderboards/events/${activeEvent.id}/end`);
                    message.success(t("ui.teacherLeaderboards.reyting_yakunlandi_va_goliblar_aniqlandi"));
                    fetchActiveEvent(selectedGroup);
                } catch (error) {
                    console.error("Xatolik", error);
                    message.error(t("ui.teacherLeaderboards.reytingni_yakunlashda_xatolik"));
                }
            }
        });
    };

    const openRateModal = (student) => {
        setSelectedStudent(student);
        setRateModalVisible(true);
    };

    const columns = [
        {
            title: t("ui.teacherLeaderboards.orin"),
            dataIndex: 'rank',
            key: 'rank',
            render: (rank) => (
                <div style={{
                    width: 30, height: 30, borderRadius: '50%',
                    background: rank === 1 ? '#FFD700' : rank === 2 ? '#C0C0C0' : rank === 3 ? '#CD7F32' : '#F5F6FA',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontWeight: 'bold', color: rank <= 3 ? 'white' : 'inherit'
                }}>
                    {rank}
                </div>
            ),
        },
        {
            title: t("ui.common.oquvchi"),
            key: 'student',
            render: (_, record) => (
                <Space>
                    <Avatar src={record.avatar} icon={<UserOutlined />} />
                    <Text strong>{record.first_name} {record.last_name}</Text>
                </Space>
            ),
        },
        {
            title: t("ui.teacherLeaderboards.umumiy_ball"),
            dataIndex: 'total_points',
            key: 'total_points',
            render: (points) => <Tag color="blue">{points || 0} {t("ui.common.ball")}</Tag>,
        },
        {
            title: t("ui.teacherLeaderboards.harakat"),
            key: 'action',
            render: (_, record) => (
                <Button
                    type="primary"
                    icon={<StarOutlined />}
                    onClick={() => openRateModal(record)}
                    size="small"
                >
                   {t("ui.common.baholash")}
                </Button>
            ),
        },
    ];

    return (
        <div style={{ padding: '24px' }}>
            <PageHeader
                title={t("ui.common.reyting_va_liderlar_taxtasi")}
                subTitle={t("ui.teacherLeaderboards.guruhlar_boyicha_musobaqalar_tashkil_qiling")}
                extra={[
                    <Button
                        key="create"
                        type="primary"
                        icon={<PlusOutlined />}
                        onClick={() => setCreateModalVisible(true)}
                    >
                       {t("ui.teacherLeaderboards.yangi_musobaqa")}
                    </Button>
                ]}
            />

            <Row gutter={[24, 24]}>
                <Col xs={24} md={6}>
                    <Card title={t("ui.teacherLeaderboards.guruhni_tanlang")} bordered={false} className="shadow-sm">
                        <Select
                            style={{ width: '100%' }}
                            value={selectedGroup}
                            onChange={setSelectedGroup}
                            placeholder={t("ui.teacherLeaderboards.guruhni_tanlang")}
                        >
                            {groups.map(group => (
                                <Option key={group.id} value={group.id}>{group.name}</Option>
                            ))}
                        </Select>
                    </Card>
                </Col>

                <Col xs={24} md={18}>
                    <Card
                        title={
                            <Space>
                                <TrophyOutlined style={{ color: '#faad14' }} />
                               {t("ui.teacherLeaderboards.aktiv_musobaqa")}
                            </Space>
                        }
                        bordered={false}
                        className="shadow-sm"
                        extra={
                            activeEvent && (
                                <Button danger onClick={handleEndEvent}>
                                   {t("ui.teacherLeaderboards.musobaqani_yakunlash")}
                                </Button>
                            )
                        }
                    >
                        {loading ? (
                            <p>{t("ui.teacherLeaderboards.yuklanmoqda")}</p>
                        ) : !activeEvent ? (
                            <div style={{ textAlign: 'center', padding: '40px 0' }}>
                                <TrophyOutlined style={{ fontSize: 48, color: '#d9d9d9', marginBottom: 16 }} />
                                <Title level={4}>{t("ui.teacherLeaderboards.bu_guruhda_aktiv_musobaqa_yoq")}</Title>
                                <Text type="secondary">{t("ui.teacherLeaderboards.yangi_musobaqa_yaratish_tugmasini_bosing")}</Text>
                            </div>
                        ) : (
                            <>
                                <div style={{ marginBottom: 24, padding: 16, background: '#f6ffed', border: '1px solid #b7eb8f', borderRadius: 8 }}>
                                    <Row justify="space-between" align="middle">
                                        <Col>
                                            <Text strong style={{ fontSize: 16 }}>{t("ui.common.tugash_vaqti")}</Text><br />
                                            <Text>{dayjs(activeEvent.end_date).format('DD MMM YYYY, HH:mm')}</Text>
                                        </Col>
                                        <Col>
                                            <Tag color="success">{t("ui.teacherLeaderboards.aktiv")}</Tag>
                                        </Col>
                                    </Row>
                                </div>

                                <Table scroll={{ x: 'max-content' }}
                                    dataSource={rankings}
                                    columns={columns}
                                    rowKey="student_id"
                                    pagination={false}
                                />
                            </>
                        )}
                    </Card>
                </Col>
            </Row>

            {/* Create Event Modal */}
            <Modal
                title={t("ui.teacherLeaderboards.yangi_musobaqa_yaratish")}
                open={createModalVisible}
                onCancel={() => setCreateModalVisible(false)}
                footer={null}
            >
                <Form form={createForm} layout="vertical" onFinish={handleCreateEvent}>
                    <Form.Item
                        name="group_id"
                        label={t("ui.common.guruh")}
                        rules={[{ required: true, message: t("ui.teacherLeaderboards.iltimos_guruhni_tanlang") }]}
                    >
                        <Select placeholder={t("ui.teacherLeaderboards.guruhni_tanlang")}>
                            {groups.map(group => (
                                <Option key={group.id} value={group.id}>{group.name}</Option>
                            ))}
                        </Select>
                    </Form.Item>
                    <Form.Item
                        name="end_date"
                        label="Tugash muddati (Deadlayn)"
                        rules={[{ required: true, message: t("ui.teacherLeaderboards.mushobaqa_qachon_tugashini_belgilang") }]}
                    >
                        <DatePicker showTime format="YYYY-MM-DD HH:mm" style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item>
                        <Button type="primary" htmlType="submit" block>
                           {t("ui.common.yaratish")}
                        </Button>
                    </Form.Item>
                </Form>
            </Modal>

            {/* Rate Student Modal */}
            <Modal
                title={selectedStudent ? t("ui.teacherLeaderboards.baholash_2", { first_name: selectedStudent.first_name, last_name: selectedStudent.last_name }) : t("ui.common.baholash")}
                open={rateModalVisible}
                onCancel={() => setRateModalVisible(false)}
                footer={null}
            >
                <Form form={rateForm} layout="vertical" onFinish={handleRateStudent} initialValues={{ points: 10 }}>
                    <Form.Item
                        name="reason"
                        label={t("ui.teacherLeaderboards.sabab_nimaga_ball_berilmoqda")}
                        rules={[{ required: true, message: t("ui.teacherLeaderboards.sababni_tanlang") }]}
                    >
                        <Select placeholder={t("ui.common.tanlang")}>
                            <Option value="Darsdagi ishtiroki">{t("ui.teacherLeaderboards.darsdagi_ishtiroki")}</Option>
                            <Option value="Uy vazifasi">{t("ui.teacherLeaderboards.uy_vazifasi_alo_darajada")}</Option>
                            <Option value="Test natijasi">Test natijasi</Option>
                            <Option value="Boshqa yutuq">{t("ui.teacherLeaderboards.boshqa_yutuqlar_uchun")}</Option>
                        </Select>
                    </Form.Item>
                    <Form.Item
                        name="points"
                        label={t("ui.teacherLeaderboards.beriladigan_ball_miqdori")}
                        rules={[{ required: true, message: t("ui.teacherLeaderboards.ball_kiriting") }]}
                    >
                        <InputNumber min={1} max={100} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item>
                        <Button type="primary" htmlType="submit" block>
                           {t("ui.teacherLeaderboards.ballni_saqlash")}
                        </Button>
                    </Form.Item>
                </Form>
            </Modal>
        </div>
    );
};

export default TeacherLeaderboards;
