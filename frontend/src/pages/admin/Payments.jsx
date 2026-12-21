import React, { useState, useEffect } from 'react';
import {
  Table, Button, Space, Modal, Form, Input, InputNumber,
  Select, DatePicker, message, Card, Row, Col,
} from 'antd';
import { AnimatedStatistic as Statistic } from '../../components/panel/CountUp';
import {
  PlusOutlined, DollarOutlined, UserOutlined, CalendarOutlined,
  CheckCircleOutlined, ClockCircleOutlined, CloseCircleOutlined,
  FilterOutlined, ArrowUpOutlined,
} from '@ant-design/icons';
import axiosClient from '../../api/axiosClient';
import { AdminPage, B, Pill } from '../../components/AdminPage';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

const { Option } = Select;

const payStatusStyle = (s) => ({
  completed: { bg: '#d1fae5', color: '#065f46', get label() { return i18n.t("ui.payments.bajarilgan"); } },
  pending: { bg: '#fef3c7', color: '#92400e', get label() { return i18n.t("ui.common.kutilmoqda"); } },
  failed: { bg: '#fee2e2', color: '#991b1b', get label() { return i18n.t("ui.payments.rad_etilgan"); } },
}[s] || { bg: '#f1f5f9', color: '#475569', label: s });

const methodLabel = { cash: "Naqd", get card() { return i18n.t("ui.common.karta"); }, get transfer() { return i18n.t("ui.common.bank_otkazma"); }, online: "Online" };

export default function Payments() {
  const { t } = useTranslation();
  const { t: tr } = useTranslation();
  const [payments, setPayments] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [filterStatus, setFilterStatus] = useState('all');
  const [stats, setStats] = useState({ total: 0, pending: 0, completed: 0, thisMonth: 0 });
  const [form] = Form.useForm();

  const fetchPayments = async () => {
    setLoading(true);
    try {
      const { data } = await axiosClient.get('/payments/');
      setPayments(data);
      const completed = data.filter(p => p.status === 'completed');
      const pending = data.filter(p => p.status === 'pending');
      setStats({
        total: completed.reduce((s, p) => s + p.amount, 0),
        thisMonth: completed.filter(p => dayjs(p.payment_date).isAfter(dayjs().startOf('month'))).reduce((s, p) => s + p.amount, 0),
        completed: completed.length,
        pending: pending.length,
      });
    } catch { message.error(tr("ui.payments.tolovlarni_yuklashda_xatolik")); }
    finally { setLoading(false); }
  };

  const fetchStudents = async () => {
    try { const { data } = await axiosClient.get('/admin/users/', { params: { role: 'student' } }); setStudents(data); }
    catch { /* silent */ }
  };

  useEffect(() => { fetchPayments(); fetchStudents(); }, []);

  const handleSubmit = async (values) => {
    try {
      await axiosClient.post('/payments/', {
        student_id: values.student_id, amount: values.amount,
        payment_method: values.payment_method,
        payment_date: values.payment_date.format('YYYY-MM-DD'),
        description: values.description,
        status: values.status || 'completed',
      });
      message.success(tr("ui.payments.tolov_qayd_etildi"));
      setIsModalVisible(false); form.resetFields(); fetchPayments();
    } catch (e) { message.error(e.response?.data?.detail || tr("ui.common.xatolik")); }
  };

  const handleStatusChange = async (id, newStatus) => {
    try { await axiosClient.patch(`/payments/${id}`, { status: newStatus }); message.success(tr("ui.payments.holat_yangilandi")); fetchPayments(); }
    catch { message.error(tr("ui.common.yangilab_bolmadi")); }
  };

  const filteredPayments = filterStatus === 'all' ? payments : payments.filter(p => p.status === filterStatus);

  const columns = [
    {
      title: tr("ui.common.oquvchi"), key: 'student', width: 230,
      render: (_, r) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 32, height: 32, borderRadius: '50%', background: B.primary, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13, flexShrink: 0 }}>
            {r.student_name?.[0]?.toUpperCase() || '?'}
          </div>
          <span style={{ fontWeight: 600, minWidth: 0 }}>{r.student_name || 'N/A'}</span>
        </div>
      ),
    },
    {
      title: tr("ui.common.summa"), dataIndex: 'amount', key: 'amount',
      render: (v) => <span style={{ fontWeight: 700, color: B.primary, fontSize: 15 }}>{v?.toLocaleString()} {tr("ui.common.som")}</span>,
      sorter: (a, b) => a.amount - b.amount,
    },
    {
      title: tr("ui.payments.usul"), dataIndex: 'payment_method', key: 'method',
      render: (m) => <Pill bg="#dbeafe" color={B.deep}>{methodLabel[m] || m}</Pill>,
    },
    {
      title: tr("ui.common.sana"), dataIndex: 'payment_date', key: 'date',
      render: (d) => <span style={{ fontSize: 13, color: '#64748b' }}>{dayjs(d).format('DD MMM YYYY')}</span>,
      sorter: (a, b) => dayjs(a.payment_date).unix() - dayjs(b.payment_date).unix(),
    },
    {
      title: tr("ui.common.holat"), dataIndex: 'status', key: 'status',
      render: (s) => { const st = payStatusStyle(s); return <Pill bg={st.bg} color={st.color}>{st.label}</Pill>; },
      filters: [
        { text: tr("ui.payments.bajarilgan"), value: 'completed' },
        { text: tr("ui.common.kutilmoqda"), value: 'pending' },
        { text: tr("ui.payments.rad_etilgan"), value: 'failed' },
      ],
      onFilter: (v, r) => r.status === v,
    },
    {
      // No `ellipsis`: it switches the whole table to fixed column widths, which squeezed the status pills
      // out of their cells on 1024–1280px screens. Two lines of the note are shown instead.
      title: tr("ui.common.izoh"), dataIndex: 'description', key: 'description', width: 200,
      render: (t) => <span title={t} style={{ fontSize: 12, color: '#94a3b8', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t}</span>,
    },
    {
      title: tr("ui.payments.ozgartirish"), key: 'actions', width: 160,
      render: (_, r) => (
        <Select value={r.status} onChange={(v) => handleStatusChange(r.id, v)} style={{ width: 130 }} size="small">
          <Option value="completed">{tr("ui.payments.bajarilgan")}</Option>
          <Option value="pending">{tr("ui.common.kutilmoqda")}</Option>
          <Option value="failed">{tr("ui.payments.rad_etilgan")}</Option>
        </Select>
      ),
    },
  ];

  const statCardStyle = (grad, shadow) => ({
    background: grad, borderRadius: 12, boxShadow: shadow, border: 'none',
  });

  return (
    <AdminPage
      title={tr("ui.common.tolovlar")}
      subtitle={tr("ui.payments.oquvchilarning_tolovlarini_kuzatish_va_boshqarish")}
      extra={
        <Button type="primary" icon={<PlusOutlined />} size="large"
          style={{ background: B.primary, borderColor: B.primary, borderRadius: 8, fontWeight: 600 }}
          onClick={() => { form.resetFields(); setIsModalVisible(true); }}
        >
         {tr("ui.payments.tolov_qoshish")}
        </Button>
      }
    >
      {/* Stats row */}
      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        {[
          { grad: 'linear-gradient(135deg,#4F46E5,#3F37C9)', shadow: '0 4px 14px rgba(79, 70, 229,0.22)', title: tr("ui.payments.jami_daromad"), value: stats.total, suffix: tr("ui.common.som_2"), icon: <DollarOutlined /> },
          { grad: 'linear-gradient(135deg,#0891b2,#4F46E5)', shadow: '0 4px 14px rgba(8,145,178,0.22)', title: tr("ui.payments.bu_oy"), value: stats.thisMonth, suffix: tr("ui.common.som_2"), icon: <CalendarOutlined /> },
          { grad: 'linear-gradient(135deg,#059669,#0891b2)', shadow: '0 4px 14px rgba(5,150,105,0.2)', title: tr("ui.payments.bajarilgan"), value: stats.completed, suffix: tr("ui.payments.ta"), icon: <CheckCircleOutlined /> },
          { grad: 'linear-gradient(135deg,#d97706,#f59e0b)', shadow: '0 4px 14px rgba(217,119,6,0.2)', title: tr("ui.common.kutilmoqda"), value: stats.pending, suffix: tr("ui.payments.ta"), icon: <ClockCircleOutlined /> },
        ].map((s, i) => (
          <Col xs={24} sm={12} xl={6} key={i}>
            <Card variant="borderless" className="stat-on-color" style={statCardStyle(s.grad, s.shadow)}>
              <Statistic
                title={<span style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13 }}>{s.title}</span>}
                value={s.value}
                suffix={<span style={{ fontSize: 14, color: 'rgba(255,255,255,0.8)' }}>{s.suffix}</span>}
                prefix={React.cloneElement(s.icon, { style: { color: '#fff', marginRight: 4 } })}
                styles={{ content: { color: '#fff', fontWeight: 800, fontSize: 26 } }}
              />
            </Card>
          </Col>
        ))}
      </Row>

      {/* Filter */}
      <Card style={{ marginBottom: 14, borderRadius: 12, border: `1px solid ${B.border}` }}>
        <Space wrap>
          <FilterOutlined style={{ color: B.primary }} />
          <span style={{ fontWeight: 500 }}>{tr("ui.payments.holat_boyicha")}</span>
          <Select value={filterStatus} onChange={setFilterStatus} style={{ width: 160 }}>
            <Option value="all">{tr("ui.common.barchasini_korish")}</Option>
            <Option value="completed">{tr("ui.payments.bajarilgan")}</Option>
            <Option value="pending">{tr("ui.common.kutilmoqda")}</Option>
            <Option value="failed">{tr("ui.payments.rad_etilgan")}</Option>
          </Select>
        </Space>
      </Card>

      <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
        <Table columns={columns} dataSource={filteredPayments} rowKey="id" loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (t) => tr("ui.payments.jami_ta_tolov", { t }) }}
          scroll={{ x: 750 }}
        />
      </Card>

      <Modal
        title={tr("ui.payments.yangi_tolov_qayd_etish")}
        open={isModalVisible}
        onCancel={() => { setIsModalVisible(false); form.resetFields(); }}
        footer={null} width={580}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}
          initialValues={{ payment_date: dayjs(), status: 'completed', payment_method: 'cash' }}
          style={{ paddingTop: 12 }}>
          <Form.Item name="student_id" label={tr("ui.common.oquvchi")} rules={[{ required: true, message: tr("ui.payments.oquvchini_tanlang") }]}>
            <Select showSearch placeholder={tr("ui.payments.oquvchini_tanlang")} optionFilterProp="children" size="large">
              {students.map(s => (
                <Option key={s.id} value={s.id}>{s.first_name} {s.last_name} — {s.phone_number}</Option>
              ))}
            </Select>
          </Form.Item>
          <Row gutter={14}>
            <Col span={12}>
              <Form.Item name="amount" label={tr("ui.common.summa_som")} rules={[{ required: true, message: tr("ui.common.summani_kiriting") }]}>
                <InputNumber style={{ width: '100%' }} size="large" min={0}
                  formatter={v => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                  parser={v => v.replace(/\$\s?|(,*)/g, '')} placeholder="500,000" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="payment_date" label={tr("ui.common.sana")} rules={[{ required: true }]}>
                <DatePicker style={{ width: '100%' }} size="large" format="DD/MM/YYYY" />
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={14}>
            <Col span={12}>
              <Form.Item name="payment_method" label={tr("ui.common.tolov_usuli")} rules={[{ required: true }]}>
                <Select size="large">
                  <Option value="cash">{tr("ui.payments.naqd")}</Option>
                  <Option value="card">{tr("ui.common.karta")}</Option>
                  <Option value="transfer">{tr("ui.common.bank_otkazma")}</Option>
                  <Option value="online">{t("ui.payments.online")}</Option>
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="status" label={tr("ui.common.holat")} rules={[{ required: true }]}>
                <Select size="large">
                  <Option value="completed">{tr("ui.payments.bajarilgan")}</Option>
                  <Option value="pending">{tr("ui.common.kutilmoqda")}</Option>
                  <Option value="failed">{tr("ui.payments.rad_etilgan")}</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="description" label={tr("ui.common.izoh")}>
            <Input.TextArea rows={3} placeholder={tr("ui.payments.yanvar_uchun_oylik_tolov_ielts")} />
          </Form.Item>
          <Form.Item style={{ marginBottom: 0 }}>
            <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
              <Button onClick={() => setIsModalVisible(false)}>{tr("ui.common.bekor_qilish")}</Button>
              <Button type="primary" htmlType="submit" style={{ background: B.primary }}>{tr("ui.common.qayd_etish")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>
    </AdminPage>
  );
}