import React, { useEffect, useState } from 'react';
import { Button, Modal, Segmented, Select, Table, Typography, message } from 'antd';
import { CheckCircle2, Copy, KeyRound, RefreshCw, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import axiosClient from '../../api/axiosClient';
import { DashCard, DashEmpty } from '../../components/panel/Dash';
import { useDateFormat } from '../../components/panel/Dash';

const { Text } = Typography;
const STATUS_PILL = { pending: 'dash-pill--warn', resolved: 'dash-pill--good', rejected: 'dash-pill--muted' };

/*
 * "Telegram is not working" password requests from institution leaders. The owner calls the person,
 * checks who they are, then gives the matching leader account a temporary password (shown once).
 */
const ResetRequests = () => {
    const { t } = useTranslation();
    const r = (key, opts) => t(`pub.panel.platform.resetRequests.${key}`, opts);
    const fmt = useDateFormat();
    const [status, setStatus] = useState('pending');
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [picked, setPicked] = useState({});
    const [issued, setIssued] = useState(null);
    const [modal, modalHolder] = Modal.useModal();

    const load = async () => {
        setLoading(true);
        try {
            const { data } = await axiosClient.get('/platform/reset-requests', { params: { status } });
            setRows(data || []);
        } catch {
            message.error(t('ui.common.xatolik'));
        } finally {
            setLoading(false);
        }
    };
    useEffect(() => { load(); }, [status]);

    const issue = (row) => {
        const userId = picked[row.id] ?? row.matches?.[0]?.id;
        const account = row.matches?.find((m) => m.id === userId);
        if (!account) { message.warning(r('pickAccount')); return; }
        modal.confirm({
            title: r('confirmTitle'),
            content: r('confirmText', { name: `${account.first_name || ''} ${account.last_name || ''}`.trim(), institution: account.institution_name || '—' }),
            okText: r('issue'),
            cancelText: r('cancel'),
            centered: true,
            onOk: async () => {
                const { data } = await axiosClient.post(`/platform/reset-requests/${row.id}/temp-password`, { user_id: userId });
                setIssued({ password: data.temporary_password, phone: account.phone_number });
                load();
            },
        });
    };

    const reject = (row) => modal.confirm({
        title: r('rejectTitle'),
        okText: r('reject'),
        cancelText: r('cancel'),
        okButtonProps: { danger: true },
        centered: true,
        onOk: async () => { await axiosClient.post(`/platform/reset-requests/${row.id}/reject`); load(); },
    });

    const copy = async () => {
        try { await navigator.clipboard.writeText(issued.password); message.success(r('copied')); } catch { /* clipboard blocked */ }
    };

    return (
        <div>
            {modalHolder}
            <div className="pn-page-head">
                <div>
                    <h2>{r('title')}</h2>
                    <p>{r('sub')}</p>
                </div>
                <Button icon={<RefreshCw size={16} />} onClick={load} loading={loading}>{t('pub.panel.platform.refresh')}</Button>
            </div>

            <Segmented value={status} onChange={setStatus} style={{ marginBottom: 16 }}
                options={['pending', 'resolved', 'rejected'].map((s) => ({ value: s, label: r(`status.${s}`) }))} />

            <DashCard flush>
                <Table
                    dataSource={rows}
                    rowKey="id"
                    loading={loading}
                    scroll={{ x: 'max-content' }}
                    pagination={{ pageSize: 20, hideOnSinglePage: true }}
                    locale={{ emptyText: <DashEmpty icon={KeyRound} title={r('empty')} /> }}
                    columns={[
                        { title: r('person'), key: 'person', render: (_, row) => <><strong>{row.full_name}</strong><div><a href={`tel:${row.phone_number}`}>{row.phone_number}</a></div></> },
                        { title: r('institution'), key: 'inst', render: (_, row) => row.institution_name || '—' },
                        { title: r('note'), dataIndex: 'note', key: 'note', render: (v) => v || '—', ellipsis: true },
                        { title: r('date'), dataIndex: 'created_at', key: 'date', render: (d) => (d ? fmt(d, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—') },
                        {
                            title: r('account'), key: 'account', render: (_, row) => (row.matches?.length
                                ? <Select size="small" style={{ minWidth: 220 }} value={picked[row.id] ?? row.matches[0].id}
                                    onChange={(v) => setPicked({ ...picked, [row.id]: v })} disabled={row.status !== 'pending'}
                                    options={row.matches.map((m) => ({ value: m.id, label: `${m.first_name || ''} ${m.last_name || ''} · ${m.institution_name || '—'}` }))} />
                                : <Text type="secondary">{r('noAccount')}</Text>),
                        },
                        { title: r('statusCol'), dataIndex: 'status', key: 'status', render: (s) => <span className={`dash-pill ${STATUS_PILL[s] || ''}`}>{r(`status.${s}`)}</span> },
                        {
                            key: 'actions', render: (_, row) => row.status === 'pending' && (
                                <div style={{ display: 'flex', gap: 8 }}>
                                    <Button type="primary" size="small" icon={<CheckCircle2 size={15} />} disabled={!row.matches?.length} onClick={() => issue(row)}>{r('issue')}</Button>
                                    <Button size="small" danger icon={<XCircle size={15} />} onClick={() => reject(row)}>{r('reject')}</Button>
                                </div>
                            ),
                        },
                    ]}
                />
            </DashCard>

            <Modal open={!!issued} onCancel={() => setIssued(null)} footer={<Button type="primary" onClick={() => setIssued(null)}>{r('done')}</Button>} centered title={r('issuedTitle')}>
                {issued && (
                    <>
                        <p>{r('issuedText', { phone: issued.phone })}</p>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 12, background: 'var(--pn-surface-2)', border: '1px solid var(--pn-line)' }}>
                            <code style={{ flex: 1, fontSize: 18, fontWeight: 700, letterSpacing: '.04em' }}>{issued.password}</code>
                            <Button icon={<Copy size={15} />} onClick={copy}>{r('copy')}</Button>
                        </div>
                        <p style={{ marginTop: 12, color: 'var(--pn-muted)' }}>{r('issuedNote')}</p>
                    </>
                )}
            </Modal>
        </div>
    );
};

export default ResetRequests;
