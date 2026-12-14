import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Button, Col, Form, Image, Input, InputNumber, Modal, Row, Segmented, Spin, Tag, message } from 'antd';
import { CheckOutlined, CloseOutlined, CreditCardOutlined, FilePdfOutlined, ReloadOutlined, SendOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import axiosClient from '../../api/axiosClient';
import { getCurrentUser } from '../../api/auth';
import { AdminPage, Pill } from '../../components/AdminPage';
import { useBranding } from '../../contexts/BrandingContext';
import '../../styles/telegram.css';

const fmtMoney = (v) => Math.round(Number(v) || 0).toLocaleString('ru-RU').replace(/[\u00a0\u202f]/g, ' ');
const fmtCard = (n) => String(n || '').replace(/\D/g, '').replace(/(\d{4})(?=\d)/g, '$1 ');

const STATUS = {
  pending: { bg: '#fef3c7', color: '#92400e', key: 'ui.receipts.status_pending' },
  approved: { bg: '#d1fae5', color: '#065f46', key: 'ui.receipts.status_approved' },
  rejected: { bg: '#fee2e2', color: '#991b1b', key: 'ui.receipts.status_rejected' },
};

/** Receipt photo, fetched with the admin's token (it is not a public file). */
function ReceiptFile({ receipt }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const isPdf = receipt.file_type === 'application/pdf';

  useEffect(() => {
    let objectUrl = null;
    let alive = true;
    axiosClient
      .get(`/receipts/${receipt.id}/file`, { responseType: 'blob' })
      .then(({ data }) => {
        objectUrl = URL.createObjectURL(data);
        if (alive) setUrl(objectUrl);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [receipt.id]);

  if (failed) return <span className="rc-thumb__pdf">{t('ui.receipts.rasm_yuklanmadi')}</span>;
  if (!url) return <Spin />;
  if (isPdf) {
    return (
      <a className="rc-thumb__pdf" href={url} target="_blank" rel="noopener noreferrer">
        <FilePdfOutlined />
        <span>{t('ui.receipts.pdf_ochish')}</span>
      </a>
    );
  }
  return <Image src={url} alt={t('ui.receipts.chek_rasmi')} />;
}

export default function PaymentReceipts() {
  const { t } = useTranslation();
  const { refreshBranding } = useBranding();
  const user = getCurrentUser();
  const isOwner = ['super_admin', 'school_owner'].includes(user?.role) || user?.is_super_admin;

  const [status, setStatus] = useState('pending');
  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [counts, setCounts] = useState({ pending: 0 });
  const [bot, setBot] = useState(null);
  const [card, setCard] = useState({ number: null, holder: null });

  const [approving, setApproving] = useState(null);
  const [amount, setAmount] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [cardForm] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = status === 'all' ? {} : { status };
      const [{ data }, { data: c }] = await Promise.all([axiosClient.get('/receipts', { params }), axiosClient.get('/receipts/pending-count')]);
      setReceipts(data);
      setCounts({ pending: c.count });
      window.dispatchEvent(new CustomEvent('receipts:changed', { detail: c.count }));
    } catch {
      message.error(t('ui.receipts.yuklab_bolmadi'));
    } finally {
      setLoading(false);
    }
  }, [status, t]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    axiosClient.get('/telegram/info').then(({ data }) => setBot(data)).catch(() => setBot({ enabled: false }));
    axiosClient.get('/institutions/current').then(({ data }) => setCard({ number: data.payment_card_number, holder: data.payment_card_holder })).catch(() => {});
  }, []);

  // How many receipts each student has waiting: two for one student may be the same payment
  const pendingPerStudent = useMemo(() => {
    const m = new Map();
    for (const r of receipts) if (r.status === 'pending') m.set(r.student_id, (m.get(r.student_id) || 0) + 1);
    return m;
  }, [receipts]);

  const openApprove = (r) => {
    setApproving(r);
    setAmount(r.amount || r.monthly_fee || null);
  };

  const approve = async () => {
    if (!amount || amount <= 0) {
      message.error(t('ui.receipts.summani_kiriting'));
      return;
    }
    setBusy(true);
    try {
      await axiosClient.post(`/receipts/${approving.id}/approve`, { amount });
      message.success(t('ui.receipts.tasdiqlandi'));
      setApproving(null);
      load();
    } catch (e) {
      message.error(e.response?.data?.detail || t('ui.common.xatolik'));
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    setBusy(true);
    try {
      await axiosClient.post(`/receipts/${rejecting.id}/reject`, { reason });
      message.success(t('ui.receipts.rad_etildi'));
      setRejecting(null);
      setReason('');
      load();
    } catch (e) {
      message.error(e.response?.data?.detail || t('ui.common.xatolik'));
    } finally {
      setBusy(false);
    }
  };

  const saveCard = async (values) => {
    setBusy(true);
    try {
      const { data } = await axiosClient.put('/institutions/current', {
        payment_card_number: values.payment_card_number || null,
        payment_card_holder: values.payment_card_holder || null,
      });
      setCard({ number: data.payment_card_number, holder: data.payment_card_holder });
      message.success(t('ui.receipts.karta_saqlandi'));
      setCardOpen(false);
      refreshBranding?.();
    } catch (e) {
      const d = e.response?.data?.detail;
      message.error(Array.isArray(d) ? d[0]?.msg : d || t('ui.common.xatolik'));
    } finally {
      setBusy(false);
    }
  };

  const quickReasons = ['ui.receipts.sabab_aniq_emas', 'ui.receipts.sabab_summa', 'ui.receipts.sabab_tushmagan', 'ui.receipts.sabab_takroriy'];

  return (
    <AdminPage
      title={t('ui.receipts.sarlavha')}
      subtitle={t('ui.receipts.izoh')}
      extra={<Button icon={<ReloadOutlined />} onClick={load} loading={loading}>{t('ui.receipts.yangilash')}</Button>}
    >
      {bot && !bot.enabled && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }} title={t('ui.tgLink.bot_ulanmagan')} description={t('ui.tgLink.bot_ulanmagan_izoh')} />
      )}

      <div className="rc-card-strip">
        <div className="rc-card-strip__main">
          <div className="rc-card-strip__icon"><CreditCardOutlined /></div>
          <div style={{ minWidth: 0 }}>
            <div className="rc-card-strip__label">{t('ui.receipts.karta_label')}</div>
            {card.number ? (
              <>
                <div className="rc-card-strip__number">{fmtCard(card.number)}</div>
                {card.holder && <div className="rc-card-strip__holder">{card.holder}</div>}
              </>
            ) : (
              <div className="rc-card-strip__holder">{t('ui.receipts.karta_yoq')}</div>
            )}
          </div>
        </div>
        {isOwner && (
          <Button
            onClick={() => { cardForm.setFieldsValue({ payment_card_number: fmtCard(card.number), payment_card_holder: card.holder }); setCardOpen(true); }}
          >
            {card.number ? t('ui.receipts.karta_ozgartirish') : t('ui.receipts.karta_qoshish')}
          </Button>
        )}
      </div>

      <div className="rc-toolbar">
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'pending', label: `${t('ui.receipts.status_pending')}${counts.pending ? ` (${counts.pending})` : ''}` },
            { value: 'approved', label: t('ui.receipts.status_approved') },
            { value: 'rejected', label: t('ui.receipts.status_rejected') },
            { value: 'all', label: t('ui.receipts.hammasi') },
          ]}
        />
        {bot?.username && (
          <a href={`https://t.me/${bot.username}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13 }}>
            <SendOutlined /> @{bot.username}
          </a>
        )}
      </div>

      <Spin spinning={loading}>
        {receipts.length === 0 ? (
          <div className="rc-empty">
            <div className="rc-empty__icon">🧾</div>
            <div>{status === 'pending' ? t('ui.receipts.kutilayotgan_yoq') : t('ui.receipts.chek_yoq')}</div>
          </div>
        ) : (
          <Row gutter={[16, 16]}>
            {receipts.map((r) => {
              const st = STATUS[r.status] || STATUS.pending;
              const dup = r.status === 'pending' ? (pendingPerStudent.get(r.student_id) || 0) - 1 : 0;
              return (
                <Col key={r.id} xs={24} sm={12} xl={8} xxl={6}>
                  <div className={`rc-item${r.status === 'pending' ? ' rc-item--pending' : ''}`}>
                    <div className="rc-thumb">
                      <ReceiptFile receipt={r} />
                      <div className="rc-thumb__badge"><Pill bg={st.bg} color={st.color}>{t(st.key)}</Pill></div>
                    </div>
                    <div className="rc-body">
                      <div className="rc-name">{r.student_name || '—'}</div>
                      <div className="rc-amount">{r.amount ? `${fmtMoney(r.amount)} ${t('ui.common.som')}` : '—'}</div>
                      <div className="rc-meta">
                        {(r.parent_name || r.parent_phone_number) && (
                          <span>👪 {[r.parent_name, r.parent_phone_number].filter(Boolean).join(' · ')}</span>
                        )}
                        <span>🕓 {dayjs(r.created_at).format('DD.MM.YYYY HH:mm')}</span>
                        {r.reviewed_at && r.status !== 'pending' && <span>✔ {dayjs(r.reviewed_at).format('DD.MM.YYYY HH:mm')}</span>}
                      </div>
                      {dup > 0 && <Tag color="orange" style={{ alignSelf: 'flex-start', margin: 0 }}>{t('ui.receipts.yana_chek', { n: dup })}</Tag>}
                      {r.status === 'rejected' && r.reject_reason && <div className="rc-reason">{r.reject_reason}</div>}
                      {r.status === 'pending' && (
                        <div className="rc-actions">
                          <Button type="primary" className="rc-approve" icon={<CheckOutlined />} onClick={() => openApprove(r)}>
                            {t('ui.receipts.tasdiqlash')}
                          </Button>
                          <Button danger className="rc-reject" icon={<CloseOutlined />} onClick={() => { setRejecting(r); setReason(''); }}>
                            {t('ui.receipts.rad_etish')}
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </Col>
              );
            })}
          </Row>
        )}
      </Spin>

      <Modal
        open={!!approving}
        title={t('ui.receipts.tasdiqlash_sarlavha')}
        onCancel={() => setApproving(null)}
        onOk={approve}
        okText={t('ui.receipts.tasdiqlash')}
        cancelText={t('ui.common.bekor_qilish')}
        confirmLoading={busy}
        okButtonProps={{ className: 'rc-approve' }}
        destroyOnHidden
      >
        {approving && (
          <>
            <p style={{ marginBottom: 8 }}><b>{approving.student_name}</b></p>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>{t('ui.receipts.tushgan_summa')}</div>
            <InputNumber
              value={amount}
              onChange={setAmount}
              min={0}
              step={10000}
              size="large"
              style={{ width: '100%' }}
              formatter={(v) => `${v}`.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}
              parser={(v) => v.replace(/\s/g, '')}
              suffix={t('ui.common.som')}
            />
            <div className="rc-approve-note">
              {t('ui.receipts.tasdiqlangach')}
              <ul>
                <li>{t('ui.receipts.natija1')}</li>
                <li>{t('ui.receipts.natija2')}</li>
                <li>{t('ui.receipts.natija3')}</li>
              </ul>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={!!rejecting}
        title={t('ui.receipts.rad_sarlavha')}
        onCancel={() => setRejecting(null)}
        onOk={reject}
        okText={t('ui.receipts.rad_etish')}
        okButtonProps={{ danger: true, className: 'rc-reject-solid' }}
        cancelText={t('ui.common.bekor_qilish')}
        confirmLoading={busy}
        destroyOnHidden
      >
        {rejecting && <p style={{ marginBottom: 10 }}><b>{rejecting.student_name}</b></p>}
        <div className="rc-reasons">
          {quickReasons.map((k) => (
            <Tag key={k} color={reason === t(k) ? 'red' : 'default'} onClick={() => setReason(t(k))}>{t(k)}</Tag>
          ))}
        </div>
        <Input.TextArea rows={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('ui.receipts.sabab_placeholder')} />
        <div className="rc-approve-note">{t('ui.receipts.rad_izoh')}</div>
      </Modal>

      <Modal
        open={cardOpen}
        title={t('ui.receipts.karta_sarlavha')}
        onCancel={() => setCardOpen(false)}
        onOk={() => cardForm.submit()}
        okText={t('ui.common.saqlash')}
        cancelText={t('ui.common.bekor_qilish')}
        confirmLoading={busy}
        destroyOnHidden
      >
        <Form form={cardForm} layout="vertical" onFinish={saveCard} style={{ marginTop: 12 }}>
          <Form.Item
            name="payment_card_number"
            label={t('ui.receipts.karta_raqami')}
            normalize={(v) => fmtCard(v).slice(0, 23)}
            rules={[{ validator: (_, v) => (!v || /^\d{16,19}$/.test(String(v).replace(/\s/g, '')) ? Promise.resolve() : Promise.reject(new Error(t('ui.receipts.karta_xato')))) }]}
          >
            <Input size="large" inputMode="numeric" placeholder="8600 1234 5678 9012" autoComplete="off" />
          </Form.Item>
          <Form.Item name="payment_card_holder" label={t('ui.receipts.karta_egasi')}>
            <Input size="large" placeholder="ALIYEV ALI" maxLength={120} autoComplete="off" />
          </Form.Item>
          <div className="rc-approve-note">{t('ui.receipts.karta_izoh')}</div>
        </Form>
      </Modal>
    </AdminPage>
  );
}
