import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Input, Modal, QRCode, Space, Spin, Tag, message } from 'antd';
import { CheckCircleFilled, ClockCircleOutlined, CopyOutlined, CreditCardOutlined, DisconnectOutlined, QrcodeOutlined, SendOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import axiosClient from '../api/axiosClient';
import '../styles/telegram.css';

export const TELEGRAM_BLUE = '#229ED9';

async function copy(text) {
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
}

/**
 * A student's parent link to the Telegram bot: the parent opens it (or scans the QR code),
 * shares their number, and the bot links them when it matches the parent phone saved here.
 */
export function TelegramLinkPanel({ student, compact = false, onChanged }) {
  const { t } = useTranslation();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showQr, setShowQr] = useState(!compact);
  const [requesting, setRequesting] = useState(false);

  const load = useCallback(async () => {
    if (!student?.id) return;
    setLoading(true);
    try {
      const { data } = await axiosClient.get(`/telegram/students/${student.id}/link`);
      setInfo(data);
    } catch {
      setInfo({ error: true });
    } finally {
      setLoading(false);
    }
  }, [student?.id]);

  useEffect(() => { load(); }, [load]);

  const unlink = () => {
    Modal.confirm({
      title: t('ui.tgLink.uzish_savol'),
      content: t('ui.tgLink.uzish_izoh'),
      okText: t('ui.tgLink.uzish'),
      okType: 'danger',
      onOk: async () => {
        await axiosClient.delete(`/telegram/students/${student.id}/link`);
        message.success(t('ui.tgLink.uzildi'));
        load();
        onChanged?.();
      },
    });
  };

  // "To'lov qilishingiz zarur": the bot sends the parent the child's name, the amount and the card button
  const requestPayment = async () => {
    setRequesting(true);
    try {
      await axiosClient.post(`/telegram/students/${student.id}/payment-request`);
      message.success(t('ui.tgLink.tolov_yuborildi'));
    } catch (err) {
      message.error(err.response?.data?.detail || t('ui.tgLink.tolov_yuborilmadi'));
    } finally {
      setRequesting(false);
    }
  };

  if (loading && !info) return <div style={{ textAlign: 'center', padding: 24 }}><Spin /></div>;
  if (!info) return null;
  if (info.error) return <Alert type="error" showIcon title={t('ui.tgLink.yuklab_bolmadi')} />;
  if (!info.enabled) return <Alert type="warning" showIcon title={t('ui.tgLink.bot_ulanmagan')} description={t('ui.tgLink.bot_ulanmagan_izoh')} />;

  const noPhone = !info.parent_phone_number;
  return (
    <div className="tg-link">
      <div className="tg-link__status">
        {info.linked ? (
          <Tag icon={<CheckCircleFilled />} color="success">{t('ui.tgLink.ulangan')}</Tag>
        ) : (
          <Tag icon={<ClockCircleOutlined />} color="default">{t('ui.tgLink.ulanmagan')}</Tag>
        )}
        {info.parent_phone_number && <span className="tg-link__phone">{t('ui.tgLink.ota_ona_raqami')}: <b>{info.parent_phone_number}</b></span>}
      </div>

      {noPhone && <Alert type="warning" showIcon style={{ marginBottom: 12 }} title={t('ui.tgLink.raqam_yoq')} />}

      <Space.Compact style={{ width: '100%' }}>
        <Input value={info.url} readOnly aria-label={t('ui.tgLink.havola')} />
        <Button icon={<CopyOutlined />} onClick={async () => { await copy(info.url); message.success(t('ui.tgLink.nusxalandi')); }}>
          {t('ui.tgLink.nusxa')}
        </Button>
      </Space.Compact>

      <div className="tg-link__actions">
        <Button type="primary" className="tg-blue" icon={<SendOutlined />} href={info.url} target="_blank" rel="noopener noreferrer">
          {t('ui.tgLink.telegramda_ochish')}
        </Button>
        {compact && (
          <Button icon={<QrcodeOutlined />} onClick={() => setShowQr((v) => !v)}>{t('ui.tgLink.qr_kod')}</Button>
        )}
        {info.linked && (
          <Button icon={<CreditCardOutlined />} loading={requesting} onClick={requestPayment}>{t('ui.tgLink.tolov_zarur')}</Button>
        )}
        {info.linked && (
          <Button type="text" danger icon={<DisconnectOutlined />} onClick={unlink}>{t('ui.tgLink.uzish')}</Button>
        )}
      </div>

      {showQr && (
        <div className="tg-link__qr">
          <QRCode value={info.url} size={168} bordered={false} color="#0f172a" bgColor="#ffffff" />
          <span>{t('ui.tgLink.qr_izoh')}</span>
        </div>
      )}

      <ol className="tg-link__steps">
        <li>{t('ui.tgLink.qadam1')}</li>
        <li>{t('ui.tgLink.qadam2')}</li>
        <li>{t('ui.tgLink.qadam3')}</li>
      </ol>
    </div>
  );
}

export default function TelegramParentLinkModal({ student, open, onClose, onChanged }) {
  const { t } = useTranslation();
  const name = `${student?.first_name || ''} ${student?.last_name || ''}`.trim();
  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={<Button onClick={onClose}>{t('ui.common.yopish')}</Button>}
      title={<span><SendOutlined style={{ color: TELEGRAM_BLUE }} /> {t('ui.tgLink.sarlavha')}{name ? ` — ${name}` : ''}</span>}
      destroyOnHidden
      width={520}
    >
      {open && student && <TelegramLinkPanel student={student} onChanged={onChanged} />}
    </Modal>
  );
}
