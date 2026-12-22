import React, { useState, useEffect } from 'react';
import {
  Table, Button, Space, Input, Select, Modal,
  Form, message, Card, Row, Col, Avatar, Badge,
} from 'antd';
import {
  PlusOutlined, EditOutlined, DeleteOutlined, SearchOutlined,
  UserOutlined, PhoneOutlined, MailOutlined, LockOutlined,
  StarOutlined, EyeOutlined, CopyOutlined, KeyOutlined, FileExcelOutlined, SendOutlined,
} from '@ant-design/icons';
import { Rate, Descriptions, Drawer } from 'antd';
import axiosClient from '../../api/axiosClient';
import { ROLE_HOME, getCurrentUser } from '../../api/auth';
import ImportStudentsModal from '../../components/ImportStudentsModal';
import TelegramParentLinkModal, { TelegramLinkPanel, TELEGRAM_BLUE } from '../../components/TelegramParentLink';
import { startImpersonation } from '../../api/session';
import { AdminPage, B, roleTagStyle, Pill } from '../../components/AdminPage';
import { useTranslation } from 'react-i18next';

const { Search } = Input;
const { Option } = Select;
const CODE_ROLES = ['student', 'teacher', 'school_teacher'];
const TEACHER_ROLES = ['teacher', 'school_teacher'];
const fullName = (u) => `${u?.first_name || ''} ${u?.last_name || ''}`.trim();

// Separate admin pages for each kind of account; no scope = every account
const SCOPES = {
  students: { roles: ['student'], title: 'ui.common.oquvchilar', add: 'ui.users.oquvchi_qoshish' },
  teachers: { roles: ['teacher', 'school_teacher'], title: 'ui.common.oqituvchilar', add: 'ui.users.oqituvchi_qoshish' },
  admins: { roles: ['admin', 'staff'], title: 'ui.users.adminlar', add: 'ui.users.admin_qoshish' },
  superAdmins: { roles: ['super_admin'], title: 'ui.users.super_adminlar', add: 'ui.users.super_admin_qoshish' },
};
const ROLE_OPTIONS = [
  ['student', 'ui.common.oquvchi'],
  ['teacher', 'ui.common.oqituvchi'],
  ['school_teacher', 'ui.common.maktab_oqituvchisi'],
  ['staff', 'ui.common.xodim'],
  ['admin', 'ui.common.admin'],
  ['super_admin', 'ui.common.super_admin'],
];
// Roles that work in one branch (owners and admins run the whole center)
const BRANCH_ROLES = ['student', 'teacher', 'school_teacher', 'staff'];

export default function Users({ scope }) {
  const { t } = useTranslation();
  const scopeDef = SCOPES[scope];
  const roleOptions = scopeDef ? ROLE_OPTIONS.filter(([r]) => scopeDef.roles.includes(r)) : ROLE_OPTIONS;
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [modalMode, setModalMode] = useState('create');
  const [selectedUser, setSelectedUser] = useState(null);
  const [form] = Form.useForm();
  const selectedRole = Form.useWatch('role', form);
  const [searchText, setSearchText] = useState('');
  const [roleFilter, setRoleFilter] = useState(null);
  const [statusFilter, setStatusFilter] = useState(null);
  const [branchFilter, setBranchFilter] = useState(null);

  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const [ratingTarget, setRatingTarget] = useState(null);
  const [ratingValue, setRatingValue] = useState(0);
  const [ratingComment, setRatingComment] = useState('');

  // View user drawer
  const [viewUser, setViewUser] = useState(null);
  // Phone + password shown once after creating a user or issuing a new password
  const [credentials, setCredentials] = useState(null);
  // Student whose parent link to the Telegram bot is open
  const [tgStudent, setTgStudent] = useState(null);
  // Subjects (for teachers) and groups (to link students to a teacher)
  const [subjects, setSubjects] = useState([]);
  const [groups, setGroups] = useState([]);
  const [branches, setBranches] = useState([]);
  const selectedBranch = Form.useWatch('branch_id', form);
  // Branch controls only matter once the center has more than one branch
  const multiBranch = branches.length > 1;

  // 8 digits like the passwords the server issues: easy to type on a phone and to write down
  const randomPassword = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(8));
    return Array.from(bytes, (b, i) => (i === 0 ? 1 + (b % 9) : b % 10)).join('');
  };
  // Students can be added from an Excel list (schools into classes, centers into groups)
  const isSchool = getCurrentUser()?.institution_type === 'SCHOOL';
  // The teachers page imports teachers (with their subjects); every other list imports students
  const importRole = scope === 'teachers' ? 'teacher' : 'student';
  const canImport = !scopeDef || scopeDef.roles.includes('student') || importRole === 'teacher';
  const [importOpen, setImportOpen] = useState(false);
  const [classes, setClasses] = useState([]);
  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    message.success(t("ui.users.nusxalandi"));
  };
  const issuePassword = async (user) => {
    try {
      const { data } = await axiosClient.post(`/admin/users/${user.id}/reset-password`);
      setCredentials({ name: `${user.first_name} ${user.last_name || ''}`.trim(), login: data.login, password: data.password });
    } catch { message.error(t("ui.users.parolni_yangilab_bolmadi")); }
  };

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const params = { skip: 0, limit: 1000 };
      if (statusFilter !== null) params.is_active = statusFilter;
      if (searchText) params.search = searchText;
      const roles = roleFilter ? [roleFilter] : scopeDef ? scopeDef.roles : [];
      if (roles.length) params.role = roles.join(',');
      if (branchFilter) params.branch_id = branchFilter;
      const { data } = await axiosClient.get('/admin/users', { params });
      setUsers(data);
    } catch {
      message.error(t("ui.users.foydalanuvchilarni_yuklashda_xatolik"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchUsers(); }, [searchText, roleFilter, statusFilter, branchFilter]);

  const fetchLookups = async () => {
    try { const { data } = await axiosClient.get('/subjects/'); setSubjects(data); } catch { /* optional */ }
    try { const { data } = await axiosClient.get('/admin/groups/'); setGroups(data); } catch { /* optional */ }
    try { const { data } = await axiosClient.get('/branches'); setBranches(data); } catch { /* optional */ }
    if (isSchool) {
      try { const { data } = await axiosClient.get('/school_classes/', { params: { limit: 100 } }); setClasses(data); } catch { /* optional */ }
    }
  };

  // The user's own branch, else the branches of the groups they study in or teach
  const branchNames = (u) => {
    if (u.branch) return [u.branch.name];
    const ids = new Set([...(u.student_groups || []), ...(u.teaching_groups || [])].map((g) => g.id));
    return [...new Set(groups.filter((g) => ids.has(g.id) && g.branch).map((g) => g.branch.name))];
  };
  useEffect(() => { fetchLookups(); }, []);

  const groupLabel = (g) => {
    const subject = g.subject?.name || subjects.find((s) => s.id === g.subject_id)?.name;
    const teacher = g.teacher ? fullName(g.teacher) : t("ui.users.oqituvchi_yoq");
    return `${g.name}${subject && !g.name.includes(subject) ? ` · ${subject}` : ''} — ${teacher}`;
  };

  // Students linked to a teacher through the teacher's groups
  // Subjects a teacher teaches: chosen ones, plus the subjects of groups they lead
  const teacherSubjects = (teacher) => {
    const byId = new Map((teacher?.subjects || []).map((s) => [s.id, s]));
    (teacher?.teaching_groups || []).forEach((g) => { if (g.subject && !byId.has(g.subject.id)) byId.set(g.subject.id, g.subject); });
    return [...byId.values()];
  };

  const studentsOfTeacher = (teacher) => {
    const ids = new Set((teacher?.teaching_groups || []).map((g) => g.id));
    return users.filter((u) => u.role === 'student' && u.student_groups?.some((g) => ids.has(g.id)));
  };

  const handleSubmit = async (values) => {
    try {
      const payload = { ...values };
      Object.keys(payload).forEach(key => {
        if (payload[key] === '') {
          payload[key] = null;
        }
      });

      if (!TEACHER_ROLES.includes(payload.role)) delete payload.subject_ids;
      if (payload.role !== 'student') delete payload.group_ids;
      // A school student belongs to a class (sinf), not to subject groups
      if (payload.role !== 'student' || !isSchool) delete payload.school_class_id;
      if (isSchool) delete payload.group_ids;
      if (!BRANCH_ROLES.includes(payload.role)) payload.branch_id = null;

      if (modalMode === 'create') {
        // An empty password is generated here so it can be shown and handed over once
        if (!payload.password) payload.password = randomPassword();
        const { data } = await axiosClient.post('/admin/users', payload);
        message.success(t("ui.users.foydalanuvchi_yaratildi"));
        setCredentials({
          name: `${data.first_name} ${data.last_name || ''}`.trim(), login: data.phone_number || data.email, password: payload.password,
          // A new student: their parent can be sent to the Telegram bot right away
          student: data.role === 'student' ? data : null,
        });
      } else {
        await axiosClient.put(`/admin/users/${selectedUser.id}`, payload);
        message.success(t("ui.users.foydalanuvchi_yangilandi"));
      }
      setIsModalVisible(false);
      form.resetFields();
      fetchUsers();
      fetchLookups();
    } catch (e) {
      const err = e.response?.data?.detail;
      let errMsg = t("ui.common.xatolik");
      if (Array.isArray(err)) {
        errMsg = err.map((d) => d.msg).join('; ');
      } else if (typeof err === 'string') {
        errMsg = err;
      }
      message.error(errMsg);
    }
  };

  const handleDelete = (user) => {
    Modal.confirm({
      title: t("ui.users.foydalanuvchini_ochirish"),
      content: t("ui.users.ni_ochirmoqchimisiz", { first_name: user.first_name, last_name: user.last_name }),
      okText: t("ui.common.ochirish"), okType: 'danger',
      onOk: async () => {
        try {
          await axiosClient.delete(`/admin/users/${user.id}`);
          message.success(t("ui.common.ochirildi"));
          fetchUsers();
        } catch { message.error(t("ui.common.ochirib_bolmadi")); }
      },
    });
  };

  // Open the user's own panel as them: the server issues their token (and logs it in the audit log),
  // the admin's session is parked and comes back from the banner at the top of that panel.
  const openAsUser = async (user) => {
    try {
      const { data } = await axiosClient.post(`/auth/impersonate/${user.id}`);
      startImpersonation(data);
      setViewUser(null);
      // Full reload so every layout and cached profile is built for the impersonated user
      window.location.assign(ROLE_HOME[data.user?.role || user.role] || '/');
    } catch (e) {
      const detail = e.response?.data?.detail;
      message.error(typeof detail === 'string' ? detail : t("ui.common.xatolik"));
    }
  };


  const submitRating = async () => {
    if (!ratingValue) { message.error(t("ui.users.yulduzcha_tanlang")); return; }
    try {
      await axiosClient.post('/admin/users/rate-teacher', {
        teacher_id: ratingTarget.id, rating: ratingValue, comment: ratingComment
      });
      message.success(t("ui.users.reyting_yuborildi"));
      setRatingModalVisible(false);
    } catch { message.error(t("ui.users.reyting_yuborib_bolmadi")); }
  };

  const columns = [
    {
      title: t("ui.common.ism_familiya"),
      key: 'name',
      width: 240,
      render: (_, r) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <Avatar style={{ background: B.primary, fontWeight: 700, fontSize: 13 }} size={34}>
            {r.first_name?.[0]?.toUpperCase()}
          </Avatar>
          <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--pn-ink)' }}>
              {r.first_name} {r.last_name}
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8' }}>{r.email}</div>
          </div>
        </div>
      ),
      sorter: (a, b) => a.first_name.localeCompare(b.first_name),
    },
    {
      title: t("ui.common.telefon"),
      dataIndex: 'phone_number',
      key: 'phone',
      width: 150,
      render: (p) => <span style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{p || '—'}</span>,
    },
    {
      title: t("ui.users.rol"),
      dataIndex: 'role',
      key: 'role',
      render: (role) => {
        const s = roleTagStyle(role);
        return <Pill bg={s.bg} color={s.color}>{s.label}</Pill>;
      },
    },
    ...(multiBranch ? [{
      title: t("ui.groups.filial"),
      key: 'branch',
      render: (_, r) => {
        const names = branchNames(r);
        if (!names.length) return <span style={{ color: '#cbd5e1' }}>—</span>;
        return (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {names.map((n) => <Pill key={n} bg="#fef3c7" color="#92400e">{n}</Pill>)}
          </div>
        );
      },
    }] : []),
    {
      title: isSchool ? "Sinf / fan" : t("ui.common.guruhlar"),
      key: 'groups',
      render: (_, r) => {
        if (TEACHER_ROLES.includes(r.role)) {
          if (!teacherSubjects(r).length) return <span style={{ color: '#cbd5e1' }}>—</span>;
          return (
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {teacherSubjects(r).map((s) => <Pill key={s.id} bg="#ede9fe" color="#6d28d9">{s.name}</Pill>)}
            </div>
          );
        }
        if (r.role !== 'student') return <span style={{ color: '#cbd5e1' }}>—</span>;
        if (isSchool) {
          return r.school_class
            ? <Pill bg="#e0f2fe" color="#0369a1">{r.school_class.name}</Pill>
            : <Pill bg="#f1f5f9" color="#64748b">Sinfga biriktirilmagan</Pill>;
        }
        if (!r.student_groups?.length) return <Pill bg="#f1f5f9" color="#64748b">{t("ui.users.guruh_yoq")}</Pill>;
        return (
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {r.student_groups.slice(0, 2).map(g => (
              <Pill key={g.id} bg="#e0f2fe" color="#0369a1">
                {g.name}{g.teacher ? ` · ${fullName(g.teacher)}` : ''}
              </Pill>
            ))}
            {r.student_groups.length > 2 && (
              <Pill bg="#f1f5f9" color="#475569">+{r.student_groups.length - 2}</Pill>
            )}
          </div>
        );
      },
    },
    {
      title: t("ui.common.holat"),
      dataIndex: 'is_active',
      key: 'status',
      responsive: ['xl'],
      render: (v) => (
        <Pill bg={v ? '#d1fae5' : '#fee2e2'} color={v ? '#065f46' : '#991b1b'}>
          {v ? t("ui.common.faol") : t("ui.common.faol_emas")}
        </Pill>
      ),
    },
    {
      title: t("ui.common.amallar"),
      key: 'actions',
      fixed: 'right',
      width: 300,
      render: (_, r) => (
        <Space size={4} className="users-actions">
          {CODE_ROLES.includes(r.role) && r.role !== 'student' && (
            <Button type="text" size="small" icon={<StarOutlined />} aria-label={t("ui.users.reyting_berish")}
              style={{ color: '#d97706' }}
              onClick={() => { setRatingTarget(r); setRatingValue(0); setRatingComment(''); setRatingModalVisible(true); }}
              title={t("ui.users.reyting_berish")}
            />
          )}
          <Button type="text" size="small" icon={<EyeOutlined />} aria-label={t("ui.users.dashboardni_korish")}
            style={{ color: '#0891b2' }}
            onClick={() => setViewUser(r)}
            title={t("ui.users.dashboardni_korish")}
          />
          <Button type="text" size="small" icon={<KeyOutlined />} aria-label={t("ui.users.yangi_parol_berish")}
            title={t("ui.users.yangi_parol_berish")}
            onClick={() => issuePassword(r)}
          />
          <Button type="text" size="small" icon={<EditOutlined />} title={t("ui.common.tahrirlash")} aria-label={t("ui.common.tahrirlash")}
            style={{ color: B.primary }}
            onClick={() => {
              setModalMode('edit'); setSelectedUser(r);
              form.setFieldsValue({
                first_name: r.first_name,
                last_name: r.last_name,
                phone_number: r.phone_number,
                email: r.email,
                role: r.role,
                is_active: r.is_active,
                parent_name: r.parent_name,
                parent_phone_number: r.parent_phone_number,
                branch_id: r.branch?.id ?? null,
                subject_ids: (r.subjects || []).map((s) => s.id),
                group_ids: (r.student_groups || []).map((g) => g.id),
                school_class_id: r.school_class?.id ?? null,
              });
              setIsModalVisible(true);
            }}
          />
          <Button type="text" size="small" icon={<DeleteOutlined />} danger title={t("ui.common.ochirish")} aria-label={t("ui.common.ochirish")}
            onClick={() => handleDelete(r)} disabled={r.is_super_admin}
          />
          {/* Last and labelled, so the parent's bot (link, "payment required") is easy to find */}
          {r.role === 'student' && (
            <Button size="small" icon={<SendOutlined />}
              className={r.parent_telegram_chat_id ? 'tg-blue users-actions__tg' : 'tg-outline users-actions__tg'}
              aria-label={t("ui.tgLink.sarlavha")}
              title={`${t("ui.tgLink.sarlavha")} — ${r.parent_telegram_chat_id ? t("ui.tgLink.ulangan") : t("ui.tgLink.ulanmagan")}`}
              onClick={() => setTgStudent(r)}
            >
              Telegram
            </Button>
          )}
        </Space>
      ),
    },
  ];

  return (
    <AdminPage
      title={scopeDef ? t(scopeDef.title) : t("ui.common.foydalanuvchilar")}
      subtitle={scopeDef ? undefined : t("ui.users.oquvchi_oqituvchi_xodim_va_adminlarni")}
      extra={
        <>
          <Button type="primary" icon={<PlusOutlined />} size="large"
            style={{ background: B.primary, borderColor: B.primary, borderRadius: 8, fontWeight: 600 }}
            onClick={() => { setModalMode('create'); setSelectedUser(null); form.resetFields(); setIsModalVisible(true); }}
          >
           {t(scopeDef ? scopeDef.add : "ui.users.foydalanuvchi_qoshish")}
          </Button>
          {canImport && (
            <Button icon={<FileExcelOutlined />} size="large" style={{ borderRadius: 8, fontWeight: 600 }} onClick={() => setImportOpen(true)}>
              {t("ui.import.button")}
            </Button>
          )}
        </>
      }
    >
      {/* Filters */}
      <Card style={{ marginBottom: 16, borderRadius: 12, border: `1px solid ${B.border}` }}>
        <Row gutter={[12, 12]}>
          <Col xs={24} md={12} xl={8}>
            <Search
              placeholder={t("ui.users.ism_telefon_yoki_email_boyicha")}
              allowClear
              enterButton={<SearchOutlined />}
              onSearch={setSearchText}
              onChange={(e) => !e.target.value && setSearchText('')}
            />
          </Col>
          {roleOptions.length > 1 && (
            <Col xs={12} md={6} xl={4}>
              <Select placeholder={t("ui.users.rol_boyicha")} allowClear style={{ width: '100%' }} value={roleFilter} onChange={setRoleFilter}>
                {roleOptions.map(([r, label]) => <Option key={r} value={r}>{t(label)}</Option>)}
                {!scopeDef && <Option value="guest">{t("ui.common.mehmon")}</Option>}
              </Select>
            </Col>
          )}
          {multiBranch && (
            <Col xs={12} md={6} xl={4}>
              <Select placeholder={t("ui.users.filial_boyicha")} allowClear style={{ width: '100%' }} value={branchFilter} onChange={setBranchFilter}
                options={branches.map((b) => ({ value: b.id, label: b.name }))} />
            </Col>
          )}
          <Col xs={12} md={6} xl={4}>
            <Select placeholder={t("ui.users.holat_boyicha")} allowClear style={{ width: '100%' }} onChange={setStatusFilter}>
              <Option value={true}>{t("ui.common.faol")}</Option>
              <Option value={false}>{t("ui.common.faol_emas")}</Option>
            </Select>
          </Col>
        </Row>
      </Card>

      {/* Table */}
      <Card style={{ borderRadius: 12, border: `1px solid ${B.border}` }}>
        <Table
          columns={columns}
          dataSource={users}
          rowKey="id"
          loading={loading}
          pagination={{
            pageSize: 10,
            showSizeChanger: true,
            showTotal: (total) => t("ui.users.jami_ta_foydalanuvchi", { total }),
          }}
          scroll={{ x: 'max-content' }}
        />
      </Card>

      {/* Create/Edit Modal */}
      <Modal
        title={modalMode === 'create' ? t("ui.users.yangi_foydalanuvchi") : t("ui.users.foydalanuvchini_tahrirlash")}
        open={isModalVisible}
        onCancel={() => { setIsModalVisible(false); form.resetFields(); }}
        footer={null}
        width={580}
        styles={{ header: { borderBottom: `2px solid ${B.border}` } }}
      >
        <Form form={form} layout="vertical" onFinish={handleSubmit}
          initialValues={{ role: roleOptions[0][0], is_active: true }}
          style={{ paddingTop: 12 }}
        >
          <Row gutter={14}>
            <Col span={12}>
              <Form.Item name="first_name" label={t("ui.common.ism")} rules={[{ required: true, message: t("ui.common.ismni_kiriting") }]}>
                <Input prefix={<UserOutlined />} placeholder="Sardor" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="last_name" label={t("ui.common.familiya")}>
                <Input prefix={<UserOutlined />} placeholder="Karimov" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="phone_number" label={t("ui.common.telefon_raqami")}
            rules={[{ required: true, message: t("ui.users.telefon_raqamini_kiriting") }, { pattern: /^\+?[\d\s-]+$/, message: t("ui.users.notogri_format") }]}
          >
            <Input prefix={<PhoneOutlined />} placeholder="+998 90 123 45 67" />
          </Form.Item>
          <Form.Item name="email" label="Email (ixtiyoriy)" rules={[{ type: 'email', message: t("ui.users.notogri_email") }]}>
            <Input prefix={<MailOutlined />} placeholder="user@example.com" />
          </Form.Item>
          {modalMode === 'create' && (
            <Form.Item
              name="password"
              label={t("ui.users.parol")}
              extra={t("ui.users.parol_eslatma")}
              rules={[{ min: 6, message: t("ui.users.kamida_6_ta_belgi") }]}
            >
              <Input prefix={<LockOutlined />} placeholder="Bo'sh qolsa avtomatik yaratiladi" autoComplete="new-password"
                addonAfter={<a onClick={() => form.setFieldValue('password', randomPassword())}>{t("ui.users.parol_yaratish")}</a>} />
            </Form.Item>
          )}
          <Row gutter={14}>
            <Col span={12}>
              <Form.Item name="role" label={t("ui.users.rol")} rules={[{ required: true }]}>
                <Select>
                  {roleOptions.map(([r, label]) => <Option key={r} value={r}>{t(label)}</Option>)}
                </Select>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="is_active" label={t("ui.common.holat")}>
                <Select>
                  <Option value={true}>{t("ui.common.faol")}</Option>
                  <Option value={false}>{t("ui.common.faol_emas")}</Option>
                </Select>
              </Form.Item>
            </Col>
          </Row>

          {multiBranch && BRANCH_ROLES.includes(selectedRole) && (
            <Form.Item name="branch_id" label={t("ui.groups.filial")}>
              <Select allowClear placeholder={t("ui.groups.filialni_tanlang")}
                options={branches.map((b) => ({ value: b.id, label: b.name }))} />
            </Form.Item>
          )}

          {TEACHER_ROLES.includes(selectedRole) && (
            <Form.Item name="subject_ids" label={t("ui.users.dars_beradigan_fanlari")}
              extra={subjects.length ? t("ui.users.fan_tanlang_eslatma") : t("ui.users.fan_yoq")}>
              <Select mode="multiple" allowClear showSearch optionFilterProp="label"
                placeholder={t("ui.common.fanni_tanlang")}
                options={subjects.map((s) => ({ value: s.id, label: s.name }))} />
            </Form.Item>
          )}

          {selectedRole === 'student' && isSchool && (
            <Form.Item name="school_class_id" label="Sinf" extra="O'quvchi shu sinfga qo'shiladi: barcha fanlarni sinf bilan birga o'qiydi">
              <Select allowClear showSearch optionFilterProp="label" placeholder="Sinf tanlang"
                options={classes.map((c) => ({ value: c.id, label: `${c.name} · ${c.current_students ?? 0}/${c.max_students ?? 30}` }))} />
            </Form.Item>
          )}

          {selectedRole === 'student' && !isSchool && (
            <Form.Item name="group_ids" label={t("ui.users.guruhlari_oqituvchisi")} extra={t("ui.users.guruh_tanlang_eslatma")}>
              <Select mode="multiple" allowClear showSearch optionFilterProp="label"
                placeholder={t("ui.common.guruh")}
                options={groups
                  .filter((g) => !selectedBranch || !g.branch_id || g.branch_id === selectedBranch)
                  .map((g) => ({ value: g.id, label: groupLabel(g) }))} />
            </Form.Item>
          )}

          {selectedRole === 'student' && (
            <Row gutter={14} style={{ background: '#f8fafc', padding: '12px 12px 0', borderRadius: 8, marginBottom: 16, border: `1px solid ${B.border}` }}>
              <Col span={12}>
                <Form.Item name="parent_name" label={t("ui.users.ota_ona_f_i_sh")}>
                  <Input prefix={<UserOutlined style={{ color: '#94a3b8' }} />} placeholder={t("ui.users.ota_ona_ismini_kiriting")} />
                </Form.Item>
              </Col>
              <Col span={12}>
                <Form.Item name="parent_phone_number" label={t("ui.users.ota_ona_telefon_raqami")}
                  rules={[{ pattern: /^\+?[\d\s-]+$/, message: t("ui.users.notogri_format") }]}
                >
                  <Input prefix={<PhoneOutlined style={{ color: '#94a3b8' }} />} placeholder="+998 90 123 45 67" />
                </Form.Item>
              </Col>
            </Row>
          )}
          <Form.Item style={{ marginBottom: 0 }}>
            <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
              <Button onClick={() => setIsModalVisible(false)}>{t("ui.common.bekor_qilish")}</Button>
              <Button type="primary" htmlType="submit"
                style={{ background: B.primary, borderColor: B.primary }}>
                {modalMode === 'create' ? t("ui.common.yaratish") : t("ui.common.saqlash")}
              </Button>
            </Space>
          </Form.Item>
        </Form>
      </Modal>

      {/* Rate Teacher Modal */}
      <Modal
        title={t("ui.common.oqituvchini_baholash", { v0: ratingTarget?.first_name, v1: ratingTarget?.last_name })}
        open={ratingModalVisible}
        onCancel={() => setRatingModalVisible(false)}
        footer={[
          <Button key="cancel" onClick={() => setRatingModalVisible(false)}>{t("ui.common.bekor_qilish")}</Button>,
          <Button key="submit" type="primary" onClick={submitRating}
            style={{ background: B.primary }}>{t("ui.common.yuborish")}</Button>,
        ]}
      >
        <div style={{ textAlign: 'center', margin: '24px 0 16px' }}>
          <Rate value={ratingValue} onChange={setRatingValue} style={{ fontSize: 36, color: '#d97706' }} />
        </div>
        <div style={{ fontWeight: 500, marginBottom: 8 }}>{t("ui.common.izoh_ixtiyoriy")}</div>
        <Input.TextArea rows={4} value={ratingComment}
          onChange={(e) => setRatingComment(e.target.value)}
          placeholder={t("ui.users.bu_oqituvchi_haqida_fikringizni_yozing")}
        />
      </Modal>

      {/* View User Drawer */}
      <Drawer
        open={!!viewUser}
        onClose={() => setViewUser(null)}
        title={
          viewUser && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Avatar style={{ background: B.primary, fontWeight: 700 }} size={40}>
                {viewUser.first_name?.[0]?.toUpperCase()}
              </Avatar>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{viewUser.first_name} {viewUser.last_name}</div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>{viewUser.email || viewUser.phone_number}</div>
              </div>
            </div>
          )
        }
        size="large"
        footer={
          viewUser && (
            <Button
              type="primary"
              icon={<EyeOutlined />} aria-label={t("ui.users.dashboardni_korish")}
              block
              style={{ background: '#0891b2', borderColor: '#0891b2', height: 44, fontWeight: 600 }}
              onClick={() => openAsUser(viewUser)}
            >
              {viewUser.first_name} {t("ui.users.dashboardiga_otish")}
            </Button>
          )
        }
      >
        {viewUser && (
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label={t("ui.common.ism")}>{viewUser.first_name} {viewUser.last_name}</Descriptions.Item>
            <Descriptions.Item label={t("ui.common.telefon")}>{viewUser.phone_number || '—'}</Descriptions.Item>
            <Descriptions.Item label="Email">{viewUser.email || '—'}</Descriptions.Item>
            <Descriptions.Item label={t("ui.users.rol")}>
              <Pill bg={roleTagStyle(viewUser.role).bg} color={roleTagStyle(viewUser.role).color}>
                {roleTagStyle(viewUser.role).label}
              </Pill>
            </Descriptions.Item>
            <Descriptions.Item label={t("ui.common.holat")}>
              <Pill bg={viewUser.is_active ? '#d1fae5' : '#fee2e2'} color={viewUser.is_active ? '#065f46' : '#991b1b'}>
                {viewUser.is_active ? t("ui.common.faol") : t("ui.common.faol_emas")}
              </Pill>
            </Descriptions.Item>
            {multiBranch && branchNames(viewUser).length > 0 && (
              <Descriptions.Item label={t("ui.groups.filial")}>{branchNames(viewUser).join(', ')}</Descriptions.Item>
            )}
            {isSchool && viewUser.role === 'student' && (
              <Descriptions.Item label="Sinf">{viewUser.school_class?.name || '—'}</Descriptions.Item>
            )}
            {!isSchool && viewUser.student_groups?.length > 0 && (
              <Descriptions.Item label={t("ui.common.guruhlar")}>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {viewUser.student_groups.map(g => (
                    <Pill key={g.id} bg="#e0f2fe" color="#0369a1">{g.name}</Pill>
                  ))}
                </div>
              </Descriptions.Item>
            )}
            {TEACHER_ROLES.includes(viewUser.role) && (
              <Descriptions.Item label={t("ui.common.fan")}>
                {teacherSubjects(viewUser).length ? (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {teacherSubjects(viewUser).map((s) => <Pill key={s.id} bg="#ede9fe" color="#6d28d9">{s.name}</Pill>)}
                  </div>
                ) : '—'}
              </Descriptions.Item>
            )}
            {!isSchool && TEACHER_ROLES.includes(viewUser.role) && viewUser.teaching_groups?.length > 0 && (
              <Descriptions.Item label={t("ui.common.guruhlar")}>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {viewUser.teaching_groups.map((g) => (
                    <Pill key={g.id} bg="#e0f2fe" color="#0369a1">{g.name} · {g.current_students || 0}</Pill>
                  ))}
                </div>
              </Descriptions.Item>
            )}
            {!isSchool && TEACHER_ROLES.includes(viewUser.role) && (
              <Descriptions.Item label={t("ui.users.oquvchilari")}>
                {studentsOfTeacher(viewUser).length ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {studentsOfTeacher(viewUser).map((s) => (
                      <span key={s.id}>{fullName(s)} <span style={{ color: '#94a3b8' }}>{s.phone_number}</span></span>
                    ))}
                  </div>
                ) : <span style={{ color: '#94a3b8' }}>{t("ui.users.oquvchilari_yoq")}</span>}
              </Descriptions.Item>
            )}
            {viewUser.role === 'student' && viewUser.student_groups?.some((g) => g.teacher) && (
              <Descriptions.Item label={t("ui.users.oqituvchisi")}>
                {[...new Set(viewUser.student_groups.filter((g) => g.teacher).map((g) => fullName(g.teacher)))].join(', ')}
              </Descriptions.Item>
            )}
            {viewUser.role === 'student' && viewUser.parent_name && (
              <Descriptions.Item label={t("ui.users.ota_ona")}>{viewUser.parent_name}</Descriptions.Item>
            )}
            {viewUser.role === 'student' && viewUser.parent_phone_number && (
              <Descriptions.Item label={t("ui.users.ota_ona_telfoni")}>{viewUser.parent_phone_number}</Descriptions.Item>
            )}
            {viewUser.role === 'student' && (
              <Descriptions.Item label="Telegram">
                <Space wrap>
                  <Pill bg={viewUser.parent_telegram_chat_id ? '#e0f2fe' : '#f1f5f9'} color={viewUser.parent_telegram_chat_id ? '#0369a1' : '#64748b'}>
                    {viewUser.parent_telegram_chat_id ? t("ui.tgLink.ulangan") : t("ui.tgLink.ulanmagan")}
                  </Pill>
                  <Button size="small" icon={<SendOutlined />} onClick={() => setTgStudent(viewUser)}>{t("ui.tgLink.havola")}</Button>
                </Space>
              </Descriptions.Item>
            )}
          </Descriptions>
        )}
      </Drawer>

      {/* Login details to hand over */}
      <Modal
        title={<span><KeyOutlined /> {t("ui.users.kirish_malumotlari")}</span>}
        open={!!credentials}
        onCancel={() => setCredentials(null)}
        footer={[
          <Button key="close" onClick={() => setCredentials(null)}>{t("ui.common.yopish")}</Button>,
          <Button key="copy" type="primary" icon={<CopyOutlined />}
            onClick={() => copyText(`${credentials?.login}
${credentials?.password}`)}>{t("ui.users.nusxalash")}</Button>,
        ]}
      >
        <div className="code-result">
          <p>{credentials?.name}</p>
          <Descriptions column={1} bordered size="small">
            <Descriptions.Item label={t("ui.users.login_telefon")}><code className="admin-access-code">{credentials?.login}</code></Descriptions.Item>
            <Descriptions.Item label={t("ui.users.parol_label")}><code className="admin-access-code">{credentials?.password}</code></Descriptions.Item>
          </Descriptions>
          <small>{t("ui.users.malumotlarni_bering")}</small>
        </div>
        {credentials?.student && (
          <div className="tg-newstudent">
            <div className="tg-newstudent__head"><SendOutlined style={{ color: TELEGRAM_BLUE }} /> {t("ui.tgLink.yangi_oquvchi_sarlavha")}</div>
            <div className="tg-newstudent__text">{t("ui.tgLink.yangi_oquvchi_izoh")}</div>
            <TelegramLinkPanel student={credentials.student} compact />
          </div>
        )}
      </Modal>
      <TelegramParentLinkModal
        student={tgStudent}
        open={!!tgStudent}
        onClose={() => setTgStudent(null)}
        onChanged={() => {
          fetchUsers();
          // Unlinked from the details drawer: show it there too
          setViewUser((v) => (v && v.id === tgStudent?.id ? { ...v, parent_telegram_chat_id: null } : v));
        }}
      />
      <ImportStudentsModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onDone={() => { fetchUsers(); fetchLookups(); }}
        school={isSchool}
        targets={isSchool ? classes : groups}
        role={importRole}
      />
    </AdminPage>
  );
}