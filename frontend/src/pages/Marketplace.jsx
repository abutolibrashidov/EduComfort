import React, { useCallback, useEffect, useState } from 'react';
import {
  Button, Card, Col, Empty, Form, Input, InputNumber, Modal, Row,
  Space, Switch, Tag, Typography, Upload, message, Popconfirm, Spin, Divider
} from 'antd';
import {
  PlusOutlined, ShoppingOutlined, UploadOutlined, DeleteOutlined, EditOutlined,
  GiftOutlined, CheckCircleOutlined, CloseCircleOutlined, DollarOutlined
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import axiosClient from '../api/axiosClient';
import { getCurrentUser } from '../api/auth';
import { ASSET_BASE_URL } from '../api/config';

const { Title, Text, Paragraph } = Typography;

const fmtImg = (url) => {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return `${ASSET_BASE_URL}${url}`;
};

const MANAGE_ROLES = new Set(['super_admin', 'admin', 'institution_admin', 'school_owner', 'school_principal', 'platform_owner']);

export default function Marketplace() {
  const { t } = useTranslation();
  const user = getCurrentUser();
  const canManage = MANAGE_ROLES.has(user?.role) || user?.is_super_admin || user?.is_platform_admin;

  const [status, setStatus] = useState({ enabled: false, coins: 0, can_manage: canManage });
  const [items, setItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [imageUrl, setImageUrl] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [awardOpen, setAwardOpen] = useState(false);
  const [form] = Form.useForm();
  const [awardForm] = Form.useForm();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const st = await axiosClient.get('/shop/status');
      setStatus(st.data);
      if (st.data.enabled || st.data.can_manage) {
        const [it, ord] = await Promise.all([
          axiosClient.get('/shop/items').catch(() => ({ data: [] })),
          axiosClient.get('/shop/orders', { params: { limit: 50 } }).catch(() => ({ data: [] })),
        ]);
        setItems(Array.isArray(it.data) ? it.data : []);
        setOrders(Array.isArray(ord.data) ? ord.data : []);
      } else {
        setItems([]);
        setOrders([]);
      }
    } catch (e) {
      message.error(e?.response?.data?.detail || t('common.error', "Xatolik yuz berdi"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { load(); }, [load]);

  const toggleShop = async (enabled) => {
    try {
      await axiosClient.put('/shop/toggle', { enabled });
      setStatus((s) => ({ ...s, enabled }));
      message.success(enabled ? 'Edu Shop yoqildi' : "Edu Shop o'chirildi");
      load();
    } catch (e) {
      message.error(e?.response?.data?.detail || 'Xatolik');
    }
  };

  const openCreate = () => {
    setEditing(null);
    setImageUrl(null);
    form.resetFields();
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setEditing(item);
    setImageUrl(item.image_url || null);
    form.setFieldsValue({
      name: item.name,
      description: item.description,
      price_coins: item.price_coins,
      stock: item.stock,
      is_active: item.is_active,
    });
    setModalOpen(true);
  };

  const handleUpload = async ({ file, onSuccess, onError }) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await axiosClient.post('/shop/upload', fd, { headers: { 'Content-Type': undefined } });
      setImageUrl(data.url);
      message.success('Rasm yuklandi');
      onSuccess?.(data);
    } catch (e) {
      message.error(e?.response?.data?.detail || 'Rasm yuklanmadi');
      onError?.(e);
    } finally {
      setUploading(false);
    }
  };

  const saveItem = async (values) => {
    setSaving(true);
    try {
      const payload = { ...values, image_url: imageUrl };
      if (payload.stock === '' || payload.stock === undefined) payload.stock = null;
      if (editing) {
        await axiosClient.put(`/shop/items/${editing.id}`, payload);
        message.success('Saqlandi');
      } else {
        await axiosClient.post('/shop/items', payload);
        message.success("Qo'shildi");
      }
      setModalOpen(false);
      load();
    } catch (e) {
      message.error(e?.response?.data?.detail || 'Xatolik');
    } finally {
      setSaving(false);
    }
  };

  const removeItem = async (id) => {
    try {
      await axiosClient.delete(`/shop/items/${id}`);
      message.success("O'chirildi");
      load();
    } catch (e) {
      message.error(e?.response?.data?.detail || 'Xatolik');
    }
  };

  const buyItem = async (item) => {
    try {
      const { data } = await axiosClient.post(`/shop/buy/${item.id}`);
      message.success(`Sotib olindi! Qoldiq: ${data.coins_left} coin`);
      load();
    } catch (e) {
      message.error(e?.response?.data?.detail || 'Xatolik');
    }
  };

  const giveCoins = async (values) => {
    try {
      await axiosClient.post('/shop/award', values);
      message.success('Coin berildi');
      setAwardOpen(false);
      awardForm.resetFields();
      load();
    } catch (e) {
      message.error(e?.response?.data?.detail || 'Xatolik');
    }
  };

  const markOrder = async (id, st) => {
    try {
      await axiosClient.patch(`/shop/orders/${id}`, { status: st });
      load();
    } catch (e) {
      message.error(e?.response?.data?.detail || 'Xatolik');
    }
  };

  const balanceTag = (
    <Tag color="gold" style={{ fontSize: 14, padding: '4px 10px', borderRadius: 20 }}>
      <DollarOutlined /> {status.coins || 0} coin
    </Tag>
  );

  if (loading) return <div style={{ padding: 40, textAlign: 'center' }}><Spin size="large" /></div>;

  if (!status.enabled && !canManage) {
    return (
      <div style={{ padding: 24 }}>
        <Card style={{ borderRadius: 16, textAlign: 'center', padding: 24 }}>
          <ShoppingOutlined style={{ fontSize: 48, color: '#bfbfbf' }} />
          <Title level={3} style={{ marginTop: 16 }}>Edu Shop</Title>
          <Paragraph type="secondary">Edu Shop hozircha yoqilmagan. Markaz administratori yoqishi mumkin.</Paragraph>
        </Card>
      </div>
    );
  }

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
        <div>
          <Title level={2} style={{ margin: 0 }}><ShoppingOutlined /> Edu Shop</Title>
          <Text type="secondary">Coin yig'ing va sovg'alarga almashtiring</Text>
        </div>
        <Space wrap>
          {balanceTag}
          {canManage && (
            <>
              <Space>
                <Text>Shop</Text>
                <Switch checked={!!status.enabled} onChange={toggleShop} checkedChildren="Yoqilgan" unCheckedChildren="O'chiq" />
              </Space>
              <Button icon={<GiftOutlined />} onClick={() => setAwardOpen(true)}>Coin berish</Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>Sovg'a qo'shish</Button>
            </>
          )}
        </Space>
      </div>

      {!status.enabled && canManage && (
        <Card style={{ marginBottom: 16, borderRadius: 12, borderColor: '#fde68a', background: '#fffbeb' }}>
          <Text>Edu Shop hozir o'chiq. O'quvchilar ko'rmaydi. Yoqish uchun yuqoridagi tugmani bosing.</Text>
        </Card>
      )}

      <Row gutter={[16, 16]}>
        {items.map((item) => {
          const img = fmtImg(item.image_url);
          const outOfStock = item.stock !== null && item.stock <= 0;
          return (
            <Col xs={24} sm={12} md={8} lg={6} key={item.id}>
              <Card
                hoverable
                style={{ borderRadius: 16, overflow: 'hidden', height: '100%', opacity: (!item.is_active && canManage) ? 0.65 : 1 }}
                cover={img ? (
                  <div style={{ height: 180, background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <img src={img} alt={item.name} style={{ maxWidth: '100%', maxHeight: 180, objectFit: 'contain' }} />
                  </div>
                ) : (
                  <div style={{ height: 180, background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: 40 }}>
                    <GiftOutlined />
                  </div>
                )}
              >
                <Space direction="vertical" size={6} style={{ width: '100%' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <Text strong style={{ fontSize: 16 }}>{item.name}</Text>
                    {!item.is_active && <Tag>Yashirin</Tag>}
                  </div>
                  {item.description && <Text type="secondary" style={{ fontSize: 13 }}>{item.description}</Text>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
                    <Tag color="gold" style={{ fontSize: 14, padding: '2px 10px' }}>{item.price_coins} coin</Tag>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {item.stock === null ? 'Cheksiz' : `Qoldi: ${item.stock}`}
                    </Text>
                  </div>
                  {canManage ? (
                    <Space style={{ marginTop: 8 }} wrap>
                      <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(item)}>Tahrirlash</Button>
                      <Popconfirm title="O'chirilsinmi?" onConfirm={() => removeItem(item.id)} okText="Ha" cancelText="Yo'q">
                        <Button size="small" danger icon={<DeleteOutlined />}>O'chirish</Button>
                      </Popconfirm>
                    </Space>
                  ) : (
                    <Button
                      type="primary"
                      block
                      style={{ marginTop: 8 }}
                      disabled={outOfStock || (status.coins || 0) < item.price_coins}
                      onClick={() => Modal.confirm({
                        title: 'Sotib olish',
                        content: `"${item.name}" ni ${item.price_coins} coinga olasizmi?`,
                        okText: 'Ha, olish',
                        cancelText: 'Bekor',
                        onOk: () => buyItem(item),
                      })}
                    >
                      {outOfStock ? 'Tugagan' : (status.coins || 0) < item.price_coins ? 'Coin yetmaydi' : 'Sotib olish'}
                    </Button>
                  )}
                </Space>
              </Card>
            </Col>
          );
        })}
      </Row>

      {items.length === 0 && (
        <Card style={{ borderRadius: 16, marginTop: 8 }}>
          <Empty description={canManage ? "Hali sovg'a qo'shilmagan. 'Sovg'a qo'shish' tugmasini bosing." : "Hozircha sovg'alar yo'q"} />
        </Card>
      )}

      <Divider />
      <Title level={4}>{canManage ? 'Buyurtmalar' : 'Mening buyurtmalarim'}</Title>
      {orders.length === 0 ? (
        <Text type="secondary">Buyurtmalar yo'q</Text>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {orders.map((o) => (
            <Card key={o.id} size="small" style={{ borderRadius: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <Space>
                  {o.image_url ? <img src={fmtImg(o.image_url)} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }} /> : <GiftOutlined style={{ fontSize: 24, color: '#94a3b8' }} />}
                  <div>
                    <div><Text strong>{o.item_name}</Text> <Text type="secondary">· {o.price_coins} coin</Text></div>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                      {canManage ? (o.student_name || `#${o.student_id}`) : 'Siz'} · {new Date(o.created_at).toLocaleString()}
                    </Text>
                  </div>
                </Space>
                <Space>
                  <Tag color={o.status === 'given' ? 'green' : o.status === 'cancelled' ? 'red' : 'gold'}>
                    {o.status === 'given' ? 'Berildi' : o.status === 'cancelled' ? 'Bekor' : 'Kutilmoqda'}
                  </Tag>
                  {canManage && o.status === 'pending' && (
                    <>
                      <Button size="small" type="primary" icon={<CheckCircleOutlined />} onClick={() => markOrder(o.id, 'given')}>Berildi</Button>
                      <Button size="small" danger icon={<CloseCircleOutlined />} onClick={() => markOrder(o.id, 'cancelled')}>Bekor</Button>
                    </>
                  )}
                </Space>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal title={editing ? "Sovg'ani tahrirlash" : "Yangi sovg'a"} open={modalOpen} onCancel={() => setModalOpen(false)} footer={null} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={saveItem} initialValues={{ is_active: true }}>
          <Form.Item name="name" label="Nomi" rules={[{ required: true, message: 'Nomini kiriting' }]}>
            <Input placeholder="Masalan: Strobar" />
          </Form.Item>
          <Form.Item name="description" label="Tavsif">
            <Input.TextArea rows={2} placeholder="Qisqa tavsif (ixtiyoriy)" />
          </Form.Item>
          <Form.Item label="Rasm">
            <Space direction="vertical" style={{ width: '100%' }}>
              {imageUrl && <img src={fmtImg(imageUrl)} alt="" style={{ width: 120, height: 120, objectFit: 'cover', borderRadius: 10, border: '1px solid #eee' }} />}
              <Upload showUploadList={false} customRequest={handleUpload} accept="image/*">
                <Button icon={<UploadOutlined />} loading={uploading}>{imageUrl ? "Rasmni almashtirish" : "Rasm yuklash"}</Button>
              </Upload>
            </Space>
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="price_coins" label="Narxi (coin)" rules={[{ required: true, message: 'Coin kiriting' }]}>
                <InputNumber min={1} style={{ width: '100%' }} placeholder="Masalan: 50" />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="stock" label="Soni (bo'sh = cheksiz)">
                <InputNumber min={0} style={{ width: '100%' }} placeholder="Cheksiz" />
              </Form.Item>
            </Col>
          </Row>
          {editing && (
            <Form.Item name="is_active" label="Ko'rinsin" valuePropName="checked">
              <Switch />
            </Form.Item>
          )}
          <Button type="primary" htmlType="submit" loading={saving} block>{editing ? 'Saqlash' : "Qo'shish"}</Button>
        </Form>
      </Modal>

      <Modal title="O'quvchiga coin berish" open={awardOpen} onCancel={() => setAwardOpen(false)} footer={null} destroyOnClose>
        <Form form={awardForm} layout="vertical" onFinish={giveCoins}>
          <Form.Item name="student_id" label="O'quvchi ID" rules={[{ required: true, message: 'ID kiriting' }]}>
            <InputNumber min={1} style={{ width: '100%' }} placeholder="O'quvchi ID raqami" />
          </Form.Item>
          <Form.Item name="amount" label="Coin miqdori" rules={[{ required: true, message: 'Miqdor kiriting' }]}>
            <InputNumber style={{ width: '100%' }} placeholder="Masalan: 10 (yoki -10)" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>Berish</Button>
        </Form>
      </Modal>
    </div>
  );
}
