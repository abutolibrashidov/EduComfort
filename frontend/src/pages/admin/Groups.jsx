import React, { useState, useEffect } from 'react';
import {
  Table, Button, Space, Tag, Input, Select, Modal, Form,
  message, Card, Row, Col, Tooltip, TimePicker, DatePicker,
  InputNumber, Checkbox,
} from 'antd';
import {
  PlusOutlined, EditOutlined, DeleteOutlined, SearchOutlined,
  TeamOutlined, UserOutlined, CalendarOutlined, ClockCircleOutlined,
  CheckCircleOutlined, CloseCircleOutlined, HistoryOutlined
} from '@ant-design/icons';
import dayjs from 'dayjs';
import axiosClient from '../../api/axiosClient';
import { AdminPage, B, Pill, statusTagStyle } from '../../components/AdminPage';
import { Avatar, Typography } from 'antd';
import { useBranding } from '../../contexts/BrandingContext';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { Link } from 'react-router-dom';
import { apiError, formatDays, formatTimeRange, localizedName } from '../../utils/format';

const { Search } = Input;
const { Option } = Select;
const { RangePicker } = DatePicker;
const { Text } = Typography;

const levelLabel = {
  get beginner() { return i18n.t("ui.groups.boshlangich"); }, elementary: 'Elementar',
  pre_intermediate: 'Pre-Intermediate', get intermediate() { return i18n.t("ui.groups.orta"); },
  get upper_intermediate() { return i18n.t("ui.groups.orta_yuqori"); }, get advanced() { return i18n.t("ui.groups.yuqori"); },
};

// Enter inside a field must not submit the form; only the focused submit button may
const blockEnterSubmit = (e) => {
  if (e.key !== 'Enter') return;
  const el = e.target;
  if (el.tagName === 'TEXTAREA' || (el.tagName === 'BUTTON' && el.type === 'submit')) return;
  e.preventDefault();
};

const daysOfWeek = [
  { get label() { return i18n.t("ui.groups.du"); }, value: 'Mon' }, { get label() { return i18n.t("ui.groups.se"); }, value: 'Tue' },
  { get label() { return i18n.t("ui.groups.ch"); }, value: 'Wed' }, { get label() { return i18n.t("ui.groups.pa"); }, value: 'Thu' },
  { get label() { return i18n.t("ui.groups.ju"); }, value: 'Fri' }, { get label() { return i18n.t("ui.groups.sh"); }, value: 'Sat' },
];

export default function Groups() {
  // Detect if this is a SCHOOL institution — changes all terminology
  const { t: tr } = useTranslation();
  const { branding } = useBranding();
  const isSchool = branding?.institution_type === 'SCHOOL';
  const T = isSchool
    ? { page: tr("ui.common.sinflar"), item: tr("ui.common.sinf"), items: tr("ui.common.sinflar"), create: tr("ui.common.sinf_yaratish"), search: tr("ui.groups.sinf_qidirish") }
    : { page: tr("ui.common.guruhlar"), item: tr("ui.common.guruh"), items: tr("ui.common.guruhlar"), create: tr("ui.groups.guruh_yaratish"), search: tr("ui.groups.guruh_qidirish") };

  const [groups, setGroups] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [allStudents, setAllStudents] = useState([]);
  const [groupStudents, setGroupStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [isStudentsModalVisible, setIsStudentsModalVisible] = useState(false);
  const [isTeacherModalVisible, setIsTeacherModalVisible] = useState(false);
  const [modalMode, setModalMode] = useState('create');
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [subjectFilter, setSubjectFilter] = useState(null);
  const [statusFilter, setStatusFilter] = useState(null);
  const [form] = Form.useForm();
  const [studentForm] = Form.useForm();
  const [teacherForm] = Form.useForm();

  // History Modal State
  const [isHistoryModalVisible, setIsHistoryModalVisible] = useState(false);
  const [historyData, setHistoryData] = useState({ dates: [], students: [] });
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    fetchGroups(); fetchSubjects(); fetchTeachers(); fetchBranches(); fetchAllStudents();
  }, [searchText, subjectFilter, statusFilter]);

  const fetchGroups = async () => {
    setLoading(true);
    try {
      const params = { skip: 0, limit: 1000 };
      if (subjectFilter) params.subject_id = subjectFilter;
      if (statusFilter) params.status = statusFilter;
      if (searchText) params.search = searchText;
      const { data } = await axiosClient.get('/admin/groups/', { params });
      setGroups(data);
    } catch { message.error(tr("ui.groups.guruhlarni_yuklashda_xatolik")); }
    finally { setLoading(false); }
  };
  const fetchSubjects = async () => { try { const { data } = await axiosClient.get('/subjects/'); setSubjects(data); } catch { } };
  const fetchTeachers = async () => { try { const { data } = await axiosClient.get('/admin/users/', { params: { role: 'teacher', limit: 1000 } }); setTeachers(data); } catch { } };
  const fetchBranches = async () => { try { const { data } = await axiosClient.get('/branches/'); setBranches(data); } catch { } };
  const fetchAllStudents = async () => { try { const { data } = await axiosClient.get('/admin/users/', { params: { limit: 1000 } }); setAllStudents(data); } catch { } };
  const fetchGroupStudents = async (id) => { try { const { data } = await axiosClient.get(`/admin/groups/${id}/students`); setGroupStudents(data); } catch { message.error(tr("ui.groups.guruh_oquvchilari_yuklanmadi")); } };

  const handleSubmit = async (values) => {
    try {
      const payload = {
        ...values,
        days_of_week: values.days_of_week?.join(','),
        start_time: values.start_time?.format('HH:mm:ss'),
        end_time: values.end_time?.format('HH:mm:ss'),
        start_date: values.dates?.[0]?.format('YYYY-MM-DD'),
        end_date: values.dates?.[1]?.format('YYYY-MM-DD'),
      };
      if (modalMode === 'create') {
        await axiosClient.post('/admin/groups', payload);
        message.success(tr("ui.groups.guruh_yaratildi"));
      } else {
        await axiosClient.put(`/admin/groups/${selectedGroup.id}`, payload);
        message.success(tr("ui.groups.guruh_yangilandi"));
      }
      setIsModalVisible(false); form.resetFields(); fetchGroups();
    } catch (e) { message.error(apiError(e, tr("ui.common.xatolik"))); }
  };

  const handleDelete = (group) => {
    Modal.confirm({
      title: tr("ui.groups.guruhni_ochirish"),
      content: tr("ui.groups.guruhini_ochirmoqchimisiz", { name: group.name }),
      okText: tr("ui.common.ochirish"), okType: 'danger',
      onOk: async () => { try { await axiosClient.delete(`/admin/groups/${group.id}`); message.success(tr("ui.common.ochirildi")); fetchGroups(); } catch { message.error(tr("ui.common.ochirib_bolmadi")); } },
    });
  };

  const submitTeacherAssignment = async (values) => {
    try {
      await axiosClient.put(`/admin/groups/${selectedGroup.id}`, { teacher_id: values.teacher_id });
      message.success(tr("ui.groups.oqituvchi_biriktirildi"));
      setIsTeacherModalVisible(false); fetchGroups();
    } catch (e) { message.error(apiError(e, tr("ui.groups.biriktirb_bolmadi"))); }
  };

  const handleAddStudentToGroup = async (values) => {
    try {
      await axiosClient.post(`/admin/groups/${selectedGroup.id}/students`, values);
      message.success(tr("ui.groups.oquvchi_guruhga_qoshildi"));
      studentForm.resetFields(); fetchGroupStudents(selectedGroup.id); fetchGroups();
    } catch (e) { message.error(apiError(e, tr("ui.common.qoshib_bolmadi"))); }
  };

  const handleRemoveStudent = async (studentId) => {
    try { await axiosClient.delete(`/admin/groups/${selectedGroup.id}/students/${studentId}`); message.success(tr("ui.groups.oquvchi_guruhdan_chiqarildi")); fetchGroupStudents(selectedGroup.id); fetchGroups(); }
    catch (e) { message.error(apiError(e, tr("ui.common.chiqarib_bolmadi"))); }
  };

  const fetchHistory = async (group) => {
    setSelectedGroup(group);
    setIsHistoryModalVisible(true);
    setLoadingHistory(true);
    try {
      const { data } = await axiosClient.get(`/admin/groups/${group.id}/attendance/history`);
      setHistoryData(data);
    } catch {
      message.error(tr("ui.groups.guruh_davomat_tarixini_yuklashda_xatolik"));
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleEdit = (group) => {
    setModalMode('edit'); setSelectedGroup(group);
    form.setFieldsValue({
      name: group.name, subject_id: group.subject_id, teacher_id: group.teacher_id,
      branch_id: group.branch_id, level: group.level, status: group.status,
      max_students: group.max_students,
      days_of_week: group.days_of_week?.split(','),
      start_time: group.start_time ? dayjs(group.start_time, 'HH:mm:ss') : null,
      end_time: group.end_time ? dayjs(group.end_time, 'HH:mm:ss') : null,
      dates: group.start_date && group.end_date ? [dayjs(group.start_date), dayjs(group.end_date)] : null,
    });
    setIsModalVisible(true);
  };

  const historyColumns = [
    {
      title: tr("ui.common.oquvchi"),
      key: "student",
      fixed: 'left',
      width: 200,
      render: (_, record) => (
        <Space>
          <Avatar shape="square" style={{ backgroundColor: '#f56a00' }} icon={<UserOutlined />}>
            {record.student_name?.charAt(0)}
          </Avatar>
          <Text strong>{record.student_name}</Text>
        </Space>
      ),
    },
    ...(historyData.dates || []).map(dateStr => ({
      title: dayjs(dateStr).format('DD.MM'),
      dataIndex: ['attendance', dateStr],
      key: dateStr,
      align: 'center',
      width: 70,
      render: (status) => {
        if (status === 'present') return <CheckCircleOutlined style={{ color: '#10b981' }} />;
        if (status === 'absent') return <CloseCircleOutlined style={{ color: '#ef4444' }} />;
        if (status === 'late') return <ClockCircleOutlined style={{ color: '#f59e0b' }} />;
        return <Text type="secondary">-</Text>;
      }
    }))
  ];

  const columns = [
    {
      title: tr("ui.groups.nomi", { item: T.item }), dataIndex: 'name', key: 'name',
      render: (n) => <span style={{ fontWeight: 700, color: 'var(--pn-ink)' }}>{n}</span>,
    },
    {
      title: tr("ui.common.fan"), dataIndex: 'subject', key: 'subject',
      render: (s) => s ? <Pill bg="#dbeafe" color={B.deep}>{localizedName(subjects.find((x) => x.id === s.id) || s)}</Pill> : '—',
    },
    {
      title: tr("ui.common.oqituvchi"), dataIndex: 'teacher', key: 'teacher',
      render: (t) => t ? <span><UserOutlined style={{ color: B.primary, marginRight: 5 }} />{t.first_name} {t.last_name}</span> : '—',
    },
    // Only show Level column for learning centers (not schools)
    ...(!isSchool ? [{
      title: tr("ui.groups.daraja"), dataIndex: 'level', key: 'level', responsive: ['xl'],
      render: (l) => l ? <Pill bg="#ede9fe" color="#6d28d9">{levelLabel[String(l).toLowerCase()] || l}</Pill> : '—',
    }] : []),
    {
      title: tr("ui.common.jadval"), key: 'schedule',
      render: (_, r) => (
        <div style={{ fontSize: 12 }}>
          {r.days_of_week && <div><CalendarOutlined style={{ marginRight: 4 }} />{formatDays(r.days_of_week)}</div>}
          {r.start_time && <div><ClockCircleOutlined style={{ marginRight: 4 }} />{formatTimeRange(r.start_time, r.end_time)}</div>}
        </div>
      ),
    },
    {
      title: tr("ui.common.oquvchilar"), key: 'students',
      render: (_, r) => (
        <Pill bg={r.current_students >= r.max_students ? '#fee2e2' : '#d1fae5'}
          color={r.current_students >= r.max_students ? '#991b1b' : '#065f46'}>
          {r.current_students}/{r.max_students}
        </Pill>
      ),
    },
    {
      title: tr("ui.common.holat"), dataIndex: 'status', key: 'status', responsive: ['xl'],
      render: (s) => { const st = statusTagStyle(s); return <Pill bg={st.bg} color={st.color}>{st.label}</Pill>; },
    },
    {
      title: tr("ui.common.amallar"), key: 'actions', fixed: 'right', width: 190,
      render: (_, r) => (
        <Space size={2}>
          <Tooltip title={tr("ui.groups.oqituvchi_biriktirish")}>
            <Button type="text" size="small" icon={<UserOutlined />} aria-label={tr("ui.groups.oqituvchi_biriktirish")} style={{ color: B.teal }}
              onClick={() => { setSelectedGroup(r); teacherForm.setFieldsValue({ teacher_id: r.teacher_id }); setIsTeacherModalVisible(true); }} />
          </Tooltip>
          <Tooltip title={tr("ui.groups.oquvchilarni_boshqarish")}>
            <Button type="text" size="small" icon={<TeamOutlined />} aria-label={tr("ui.groups.oquvchilarni_boshqarish")} style={{ color: B.primary }}
              onClick={() => { setSelectedGroup(r); fetchGroupStudents(r.id); setIsStudentsModalVisible(true); }} />
          </Tooltip>
          <Tooltip title={tr("ui.common.davomat_tarixi")}>
            <Button type="text" size="small" icon={<HistoryOutlined />} aria-label={tr("ui.common.davomat_tarixi")} style={{ color: '#f59e0b' }}
              onClick={() => fetchHistory(r)} />
          </Tooltip>
          <Tooltip title={tr("ui.common.tahrirlash")}>
            <Button type="text" size="small" icon={<EditOutlined />} style={{ color: B.primary }} aria-label={tr("ui.common.tahrirlash")} onClick={() => handleEdit(r)} />
          </Tooltip>
          <Tooltip title={tr("ui.common.ochirish")}>
            <Button type="text" size="small" danger icon={<DeleteOutlined />} aria-label={tr("ui.common.ochirish")} onClick={() => handleDelete(r)} />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <AdminPage
      title={T.page}
      subtitle={isSchool ? tr("ui.groups.sinflar_va_oquvchilarni_boshqarish") : tr("ui.groups.sinflar_jadvallar_va_oquvchilarni_boshqarish")}
      extra={
        <Button type="primary" icon={<PlusOutlined />} size="large"
          style={{ background: B.primary, borderColor: B.primary, borderRadius: 8, fontWeight: 600 }}
          onClick={() => { setModalMode('create'); setSelectedGroup(null); form.resetFields(); setIsModalVisible(true); }}>
          {T.create}
        </Button>
      }
    >
      {/* Filters */}
      <Card style={{ marginBottom: 14, borderRadius: 12, border: `1px solid ${B.border}` }}>
        <Row gutter={[12, 12]}>
          <Col xs={24} sm={12} md={8}>
            <Search placeholder={T.search} allowClear enterButton={<SearchOutlined />}
              onSearch={setSearchText} onChange={(e) => !e.target.value && setSearchText('')} />
          </Col>
          <Col xs={12} sm={6} md={4}>
            <Select placeholder={tr("ui.common.fan")} allowClear style={{ width: '100%' }} onChange={setSubjectFilter}>
              {subjects.map(s => <Option key={s.id} value={s.id}>{localizedName(s)}</Option>)}
            </Select>
          </Col>
          <Col xs={12} sm={6} md={4}>
            <Select placeholder={tr("ui.common.holat")} allowClear style={{ width: '100%' }} onChange={setStatusFilter}>
              <Option value="upcoming">{tr("ui.common.kutilayotgan")}</Option>
              <Option value="active">{tr("ui.common.faol")}</Option>
              <Option value="completed">{tr("ui.common.tugallangan")}</Option>
            </Select>
          </Col>
        </Row>
      </Card>

      <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
        <Table columns={columns} dataSource={groups} rowKey="id" loading={loading}
          pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (t) => tr("ui.groups.jami_ta", { t, v1: T.item.toLowerCase() }) }}
          scroll={{ x: 900 }}
        />
      </Card>

      {/* ── Create/Edit Modal ── */}
      <Modal title={modalMode === 'create' ? tr("ui.groups.yangi", { item: T.item }) : tr("ui.groups.ni_tahrirlash", { item: T.item })}
        open={isModalVisible} onCancel={() => { setIsModalVisible(false); form.resetFields(); }}
        afterClose={() => form.resetFields()}
        footer={null} width={680}>
        <Form form={form} layout="vertical" onFinish={handleSubmit} onKeyDown={blockEnterSubmit}
          initialValues={{ max_students: 12, status: 'upcoming', level: 'beginner' }}
          style={{ paddingTop: 12 }}>
          <Form.Item name="name" label={tr("ui.groups.nomi", { item: T.item })} rules={[{ required: true, message: tr("ui.groups.nomni_kiriting") }]}>
            <Input placeholder={isSchool ? tr("ui.groups.1_a_sinf_2_b") : tr("ui.groups.ingliz_tili_ertalab_ielts")} />
          </Form.Item>
          <Row gutter={14}>
            <Col span={12}>
              <Form.Item name="subject_id" label={tr("ui.common.fan")} rules={[{ required: true, message: tr("ui.common.fanni_tanlang") }]}>
                <Select placeholder={tr("ui.groups.fan_tanlang")}
                  notFoundContent={(
                    <div style={{ padding: '6px 4px' }}>
                      {tr("ui.groups.fan_yoq")} — <Link to="/admin/subjects">{tr("ui.groups.fan_qoshish")}</Link>
                    </div>
                  )}>
                  {subjects.map(s => <Option key={s.id} value={s.id}>{localizedName(s)}</Option>)}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="teacher_id" label={tr("ui.common.oqituvchi")} rules={[{ required: true, message: tr("ui.common.oqituvchini_tanlang") }]}>
                <Select placeholder={tr("ui.common.oqituvchi_tanlang")} showSearch
                  filterOption={(inp, opt) => opt.children.toLowerCase().includes(inp.toLowerCase())}>
                  {teachers.map(t => <Option key={t.id} value={t.id}>{t.first_name} {t.last_name}</Option>)}
                </Select>
              </Form.Item>
            </Col>
          </Row>
          <Row gutter={14}>
            <Col span={12}>
              <Form.Item name="branch_id" label={tr("ui.groups.filial")} rules={[{ required: true, message: tr("ui.groups.filialni_tanlang") }]}>
                <Select placeholder={tr("ui.groups.filial_tanlang")}>
                  {branches.map(b => <Option key={b.id} value={b.id}>{b.name}</Option>)}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              {/* Only relevant for learning centers, not schools */}
              {!isSchool && (
                <Form.Item name="level" label={tr("ui.groups.daraja")}>
                  <Select>
                    {Object.entries(levelLabel).map(([v, l]) => <Option key={v} value={v}>{l}</Option>)}
                  </Select>
                </Form.Item>
              )}
            </Col>
          </Row>
          <Form.Item name="days_of_week" label={tr("ui.groups.dars_kunlari")}
            rules={[{ required: true, type: 'array', min: 1, message: tr("ui.groups.kamida_bir_kun") }]}>
            <Checkbox.Group options={daysOfWeek} />
          </Form.Item>
          <Row gutter={14}>
            <Col span={12}><Form.Item name="start_time" label={tr("ui.groups.boshlanish_vaqti")}><TimePicker format="HH:mm" style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={12}>
              <Form.Item name="end_time" label={tr("ui.groups.tugash_vaqti")} dependencies={['start_time']}
                rules={[({ getFieldValue }) => ({
                  validator(_, end) {
                    const start = getFieldValue('start_time');
                    if (!start || !end || end.isAfter(start)) return Promise.resolve();
                    return Promise.reject(new Error(tr("ui.groups.tugash_vaqti_keyin")));
                  },
                })]}>
                <TimePicker format="HH:mm" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="dates" label={tr("ui.groups.boshlanish_va_tugash_sanasi")}>
            <RangePicker style={{ width: '100%' }} />
          </Form.Item>
          <Row gutter={14}>
            <Col span={12}><Form.Item name="max_students" label={isSchool ? tr("ui.groups.sinfdagi_oquvchi_soni") : tr("ui.groups.max_oquvchi")}><InputNumber min={1} max={60} style={{ width: '100%' }} /></Form.Item></Col>
            <Col span={12}>
              <Form.Item name="status" label={tr("ui.common.holat")}>
                <Select>
                  <Option value="upcoming">{tr("ui.common.kutilayotgan")}</Option>
                  <Option value="active">{tr("ui.common.faol")}</Option>
                  <Option value="completed">{tr("ui.common.tugallangan")}</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>
          <Form.Item style={{ marginBottom: 0 }}>
            <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
              <Button onClick={() => setIsModalVisible(false)}>{tr("ui.common.bekor_qilish")}</Button>
              <Button type="primary" htmlType="submit" style={{ background: B.primary }}>
                {modalMode === 'create' ? tr("ui.common.yaratish") : tr("ui.common.saqlash")}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* ── Assign Teacher Modal ── */}
      <Modal title={tr("ui.groups.oqituvchi_biriktirish_2", { v0: selectedGroup?.name })}
        open={isTeacherModalVisible} onCancel={() => setIsTeacherModalVisible(false)}
        footer={null} width={440}>
        <Form form={teacherForm} layout="vertical" onFinish={submitTeacherAssignment} style={{ paddingTop: 12 }}>
          <Form.Item name="teacher_id" label={tr("ui.common.oqituvchi_tanlang")} rules={[{ required: true }]}>
            <Select showSearch placeholder={tr("ui.groups.qidirish")} optionFilterProp="children"
              filterOption={(inp, opt) => opt.children && opt.children.toLowerCase().includes(inp.toLowerCase())}>
              {teachers.map(t => <Option key={t.id} value={t.id}>{t.first_name} {t.last_name}</Option>)}
            </Select>
          </Form.Item>
          <Form.Item style={{ marginBottom: 0 }}>
            <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
              <Button onClick={() => setIsTeacherModalVisible(false)}>{tr("ui.common.bekor")}</Button>
              <Button type="primary" htmlType="submit" style={{ background: B.primary }}>{tr("ui.groups.biriktirish")}</Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* ── Students Modal ── */}
      <Modal title={tr("ui.groups.iga_oquvchi_qoshish", { v0: selectedGroup?.name, v1: T.item.toLowerCase() })}
        open={isStudentsModalVisible} onCancel={() => setIsStudentsModalVisible(false)}
        footer={null} width={720}>
        <Card title={tr("ui.common.oquvchi_qoshish")} size="small" style={{ marginBottom: 14, borderRadius: 10, background: 'var(--pn-surface-2)' }}>
          <Form form={studentForm} layout="inline" onFinish={handleAddStudentToGroup} onKeyDown={blockEnterSubmit}>
            <Form.Item name="student_id" rules={[{ required: true }]} style={{ flex: 1 }}>
              <Select showSearch placeholder={tr("ui.groups.oquvchi_tanlang")} optionFilterProp="children"
                filterOption={(inp, opt) => opt.children.toLowerCase().includes(inp.toLowerCase())}>
                {allStudents.filter(s => s.role === 'student' || !s.role).map(s => (
                  <Option key={s.id} value={s.id} disabled={groupStudents.some(gs => gs.id === s.id)}>
                    {s.first_name} {s.last_name} ({s.phone_number})
                  </Option>
                ))}
              </Select>
            </Form.Item>
            <Form.Item>
              <Button type="primary" htmlType="submit" icon={<PlusOutlined />} style={{ background: B.primary }}>{tr("ui.common.qoshish")}</Button>
            </Form.Item>
          </Form>
        </Card>

        <Table dataSource={groupStudents} rowKey="id" pagination={false} size="small"
          columns={[
            { title: tr("ui.common.ism_familiya"), key: 'name', render: (_, r) => `${r.first_name} ${r.last_name}` },
            { title: tr("ui.common.telefon"), dataIndex: 'phone_number', key: 'phone' },
            {
              title: '', key: 'action',
              render: (_, r) => (
                <Button size="small" danger type="text" icon={<DeleteOutlined />}
                  onClick={() => handleRemoveStudent(r.id)}>{tr("ui.common.chiqarish")}</Button>
              )
            },
          ]}
        />
      </Modal>

      {/* ── Attendance History Modal ── */}
      <Modal
        title={tr("ui.groups.davomat_tarixi_2", { v0: selectedGroup?.name })}
        open={isHistoryModalVisible}
        onCancel={() => setIsHistoryModalVisible(false)}
        footer={null}
        width={900}
      >
        <Table
          columns={historyColumns}
          dataSource={historyData.students || []}
          rowKey="student_id"
          pagination={false}
          loading={loadingHistory}
          scroll={{ x: 'max-content', y: 400 }}
          size="small"
        />
      </Modal>

    </AdminPage>
  );
}