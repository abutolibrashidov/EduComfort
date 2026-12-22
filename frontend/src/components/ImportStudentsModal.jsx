/**
 * Add a whole list of students (or, with role="teacher", teachers) from an Excel (.xlsx) or CSV file.
 * Upload → check the rows (problems marked) → create: login = phone number, password = 8 random digits,
 * shown once and downloadable as an Excel file to hand out.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Upload, Button, Select, Table, Tag, Space, Alert, Typography, message } from 'antd';
import { InboxOutlined, DownloadOutlined, FileExcelOutlined, RobotOutlined, CopyOutlined, ArrowLeftOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import axiosClient from '../api/axiosClient';

const { Text } = Typography;
// Creating 300 accounts takes a while on the server (each password is hashed)
const CREATE_TIMEOUT_MS = 5 * 60 * 1000;

const saveBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const base64Blob = (b64, type) => {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type });
};

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default function ImportStudentsModal({ open, onClose, onDone, school = false, targets = [], defaultTargetId = null, role = 'student' }) {
  const { t } = useTranslation();
  // Teachers are not placed in a class or group: their file names the subjects they teach
  const teachers = role === 'teacher';
  if (teachers) targets = [];
  const [step, setStep] = useState('upload');
  const [targetId, setTargetId] = useState(defaultTargetId);
  const [reading, setReading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (open) {
      setStep('upload');
      setPreview(null);
      setResult(null);
      setTargetId(defaultTargetId);
    }
  }, [open, defaultTargetId]);

  const targetName = (id) => targets.find((x) => x.id === id)?.name;
  const issueText = (code) => t(`ui.import.issue.${code}`);
  const okRows = useMemo(() => (preview?.rows || []).filter((r) => r.status === 'ok'), [preview]);

  const downloadTemplate = async () => {
    try {
      const { data } = await axiosClient.get('/admin/users/import/template', { params: { role }, responseType: 'blob' });
      saveBlob(data, teachers ? 'oqituvchilar-namuna.xlsx' : 'oquvchilar-namuna.xlsx');
    } catch {
      message.error(t('ui.common.xatolik'));
    }
  };

  const readFile = async (file) => {
    const form = new FormData();
    form.append('file', file);
    setReading(true);
    try {
      // The client's default JSON content type would turn the FormData into JSON and drop the file
      const { data } = await axiosClient.post('/admin/users/import/preview', form, { params: { role }, headers: { 'Content-Type': 'multipart/form-data' } });
      setPreview(data);
      setStep('preview');
    } catch (e) {
      const detail = e.response?.data?.detail;
      message.error(typeof detail === 'string' ? detail : t('ui.import.errorRead'));
    } finally {
      setReading(false);
    }
    return false; // the file is sent here, not by the Upload component
  };

  const create = async () => {
    setCreating(true);
    try {
      const { data } = await axiosClient.post('/admin/users/import', { rows: okRows, target_id: targetId ?? null, role }, { timeout: CREATE_TIMEOUT_MS });
      setResult(data);
      setStep('done');
      if (data.created.length) onDone?.();
    } catch (e) {
      const detail = e.response?.data?.detail;
      message.error(typeof detail === 'string' ? detail : t('ui.common.xatolik'));
    } finally {
      setCreating(false);
    }
  };

  const downloadLogins = () => {
    if (result?.file_base64) saveBlob(base64Blob(result.file_base64, XLSX_TYPE), result.file_name || (teachers ? 'oqituvchilar-loginlari.xlsx' : 'oquvchilar-loginlari.xlsx'));
  };

  const copyLogins = async () => {
    const text = (result?.created || []).map((c) => `${c.last_name} ${c.first_name}\t${c.login}\t${c.password}`.trim()).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      message.success(t('ui.users.nusxalandi'));
    } catch {
      message.error(t('ui.common.xatolik'));
    }
  };

  const placeLabel = teachers ? t('ui.import.subjects') : school ? t('ui.common.sinf') : t('ui.common.guruh');
  const previewColumns = [
    { title: t('ui.import.colLine'), dataIndex: 'line', width: 64 },
    { title: t('ui.import.colName'), key: 'name', render: (_, r) => `${r.last_name || ''} ${r.first_name || ''}`.trim() || '—' },
    {
      title: t('ui.common.telefon'), key: 'phone', width: 150,
      render: (_, r) => (r.phone_number ? <Text style={{ whiteSpace: 'nowrap' }}>{r.phone_number}</Text> : <Text type="danger">{r.raw_phone || '—'}</Text>),
    },
    {
      title: placeLabel, key: 'place', width: 110,
      render: (_, r) => (teachers
        ? (r.subject_names?.length ? r.subject_names.join(', ') : r.raw_subjects || '—')
        : targetId ? targetName(targetId) : r.target_id ? targetName(r.target_id) || r.class_name : r.class_name || '—'),
    },
    {
      title: t('ui.common.holat'), key: 'status', width: 190,
      render: (_, r) => {
        if (r.status !== 'ok') return <Tag color="error" style={{ whiteSpace: 'normal' }}>{r.issues.map(issueText).join(', ')}</Tag>;
        const warn = !targetId && r.warnings?.length ? r.warnings : [];
        return warn.length
          ? <Tag color="warning" style={{ whiteSpace: 'normal' }}>{warn.map(issueText).join(', ')}</Tag>
          : <Tag color="success">{t('ui.import.ready')}</Tag>;
      },
    },
  ];

  const resultColumns = [
    { title: t('ui.import.colName'), key: 'name', render: (_, c) => `${c.last_name || ''} ${c.first_name}`.trim() },
    { title: t('ui.users.login_telefon'), dataIndex: 'login', width: 150, render: (v) => <code className="admin-access-code">{v}</code> },
    { title: t('ui.users.parol_label'), dataIndex: 'password', width: 110, render: (v) => <code className="admin-access-code">{v}</code> },
    { title: placeLabel, dataIndex: teachers ? 'subjects' : 'class_name', width: teachers ? 160 : 90, render: (v) => v || '—' },
  ];

  const footer = {
    upload: [<Button key="close" onClick={onClose}>{t('ui.common.bekor_qilish')}</Button>],
    preview: [
      <Button key="back" icon={<ArrowLeftOutlined />} onClick={() => setStep('upload')} disabled={creating}>{t('ui.import.again')}</Button>,
      <Button key="create" type="primary" loading={creating} disabled={!okRows.length} onClick={create}>
        {t(teachers ? 'ui.import.createTeachers' : 'ui.import.create', { n: okRows.length })}
      </Button>,
    ],
    done: [
      <Button key="copy" icon={<CopyOutlined />} onClick={copyLogins} disabled={!result?.created?.length}>{t('ui.users.nusxalash')}</Button>,
      <Button key="xlsx" type="primary" icon={<DownloadOutlined />} onClick={downloadLogins} disabled={!result?.created?.length}>{t('ui.import.download')}</Button>,
      <Button key="close" onClick={onClose}>{t('ui.common.yopish')}</Button>,
    ],
  }[step];

  return (
    <Modal
      open={open}
      onCancel={creating ? undefined : onClose}
      maskClosable={!creating}
      closable={!creating}
      title={<Space><FileExcelOutlined />{t(teachers ? 'ui.import.titleTeachers' : 'ui.import.title')}</Space>}
      width={step === 'upload' ? 560 : 860}
      footer={footer}
      destroyOnHidden
    >
      {step === 'upload' && (
        <Space orientation="vertical" size={14} style={{ width: '100%' }}>
          <Text type="secondary">{t(teachers ? 'ui.import.hintTeachers' : 'ui.import.hint')}</Text>
          <Alert type="info" showIcon title={t(teachers ? 'ui.import.loginRuleTeachers' : 'ui.import.loginRule')} />
          {targets.length > 0 && (
            <div>
              <div style={{ marginBottom: 6, fontWeight: 600 }}>{school ? t('ui.import.targetClass') : t('ui.import.targetGroup')}</div>
              <Select
                style={{ width: '100%' }}
                allowClear
                value={targetId ?? undefined}
                onChange={(v) => setTargetId(v ?? null)}
                placeholder={school ? t('ui.import.fromFileClass') : t('ui.import.fromFileGroup')}
                options={targets.map((x) => ({ value: x.id, label: x.name }))}
                showSearch
                optionFilterProp="label"
              />
            </div>
          )}
          <Upload.Dragger accept=".xlsx,.csv" multiple={false} showUploadList={false} beforeUpload={readFile} disabled={reading}>
            <p className="ant-upload-drag-icon"><InboxOutlined /></p>
            <p className="ant-upload-text">{reading ? t('ui.import.reading') : t('ui.import.drop')}</p>
            <p className="ant-upload-hint">.xlsx, .csv</p>
          </Upload.Dragger>
          <Button type="link" icon={<DownloadOutlined />} onClick={downloadTemplate} style={{ paddingInline: 0 }}>{t('ui.import.template')}</Button>
        </Space>
      )}

      {step === 'preview' && preview && (
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <Space wrap>
            <Tag color="success">{t('ui.import.okCount', { n: preview.summary.ok })}</Tag>
            {preview.summary.errors > 0 && <Tag color="error">{t('ui.import.errorCount', { n: preview.summary.errors })}</Tag>}
            {preview.ai_used && <Tag icon={<RobotOutlined />} color="processing">{t('ui.import.aiUsed')}</Tag>}
            {targetId && <Tag>{placeLabel}: {targetName(targetId)}</Tag>}
          </Space>
          {preview.summary.errors > 0 && <Text type="secondary">{t('ui.import.errorsSkipped')}</Text>}
          <Table
            size="small"
            rowKey="line"
            columns={previewColumns}
            dataSource={preview.rows}
            pagination={preview.rows.length > 50 ? { pageSize: 50, showSizeChanger: false } : false}
            scroll={{ x: 640, y: 420 }}
          />
        </Space>
      )}

      {step === 'done' && result && (
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <Alert type="success" showIcon title={t(teachers ? 'ui.import.createdTeachers' : 'ui.import.created', { n: result.created.length })}
            description={result.created.length ? t('ui.import.saveNote') : null} />
          {result.failed.length > 0 && (
            <Alert type="warning" showIcon title={t('ui.import.skipped', { n: result.failed.length })}
              description={result.failed.slice(0, 8).map((f) => `${f.line}: ${f.name || '—'} — ${issueText(f.reason)}`).join('; ')} />
          )}
          {result.created.length > 0 && (
            <Table size="small" rowKey="id" columns={resultColumns} dataSource={result.created}
              pagination={result.created.length > 50 ? { pageSize: 50, showSizeChanger: false } : false} scroll={{ x: 560, y: 380 }} />
          )}
        </Space>
      )}
    </Modal>
  );
}
