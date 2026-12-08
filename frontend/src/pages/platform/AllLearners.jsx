import React from 'react';
import { Table, Input, Tag, Button, message, Popconfirm, Space, Typography, Segmented } from 'antd';
import { SearchOutlined, DeleteOutlined, StopOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { getAllUsers, deleteUser, blockUser, unblockUser } from '../../services/platformService';
import { useTranslation } from 'react-i18next';

// Role tabs; "all" has no list and matches everyone
const ROLE_GROUPS = {
    students: ['student'],
    teachers: ['teacher', 'school_teacher'],
    admins: ['admin', 'super_admin', 'institution_admin', 'school_owner', 'school_principal', 'school_registrar'],
    all: null,
};
const inRoleGroup = (user, group) => {
    const roles = ROLE_GROUPS[group];
    return !roles || roles.includes((user.role ?? '').toString().toLowerCase());
};

const AllLearners = () => {
    const { t } = useTranslation();
    const { Title, Text } = Typography;
    const isMobile = useIsMobile();
    const [users, setUsers] = React.useState([]);
    const [loading, setLoading] = React.useState(true);
    // ✅ FIX: separate loading state for delete so table doesn't flicker
    const [deletingId, setDeletingId] = React.useState(null);
    const [searchText, setSearchText] = React.useState('');
    // Schools, learning centers and independent learners are listed separately
    const [kind, setKind] = React.useState('SCHOOL');
    const [roleGroup, setRoleGroup] = React.useState('students');

    const fetchUsers = async () => {
        try {
            const data = await getAllUsers();
            setUsers(data);
        } catch (err) {
            console.error('Failed to fetch users', err);
            message.error('Failed to fetch users');
        } finally {
            setLoading(false);
        }
    };

    React.useEffect(() => {
        fetchUsers();
    }, []);

    const handleSearch = (e) => setSearchText(e.target.value.toLowerCase());

    const kindOf = (user) => user.institution_type || (user.institution_id ? 'CENTER' : 'INDIVIDUAL');
    const ofKind = React.useMemo(() => users.filter(u => kindOf(u) === kind), [users, kind]);
    const roleCount = (group) => ofKind.filter(u => inRoleGroup(u, group)).length;

    const filteredUsers = React.useMemo(() => ofKind.filter(user => {
        if (!inRoleGroup(user, roleGroup)) return false;
        const value = searchText;
        // ✅ FIX: null-safe role check — role may be undefined or an object
        const role = (user.role ?? '').toString().toLowerCase();
        return (
            (user.name ?? '').toLowerCase().includes(value) ||
            (user.email ?? '').toLowerCase().includes(value) ||
            (user.phone ?? '').includes(value) ||
            (user.institution_name ?? '').toLowerCase().includes(value) ||
            role.includes(value)
        );
    }), [ofKind, roleGroup, searchText]);

    const s = (key) => t(`pub.panel.platform.split.${key}`);
    const kindCount = (k) => users.filter(u => kindOf(u) === k).length;

    const handleDelete = async (id) => {
        // ✅ FIX: prevent double-click while delete is in-flight
        if (deletingId === id) return;
        setDeletingId(id);

        try {
            console.log(`🗑️ Attempting to delete user ID: ${id}`);
            const result = await deleteUser(id);
            console.log('✅ Delete API response:', result);

            // ✅ Optimistic UI — remove from local state immediately
            // Works for both 'processing' (new delete) and 'already_deleted' (idempotent)
            setUsers(prev => prev.filter(u => u.id !== id));

            message.success(result.message || t("ui.allLearners.deleted"));
            // NOTE: no fetchUsers() here — the backend soft-delete means the user
            // would come back in the GET response until background hard-delete finishes.
            // The optimistic removal above is the source of truth for the UI.
        } catch (err) {
            console.error('❌ Delete error:', err);
            const errorMsg = err.response?.data?.detail || err.message || t("ui.allLearners.unknown_error");
            message.error(t("ui.allLearners.delete_failed", { p1: errorMsg }));
        } finally {
            setDeletingId(null);
        }
    };

    const handleBlock = async (record) => {
        try {
            if (record.is_active) {
                await blockUser(record.id);
                message.warning(t("ui.allLearners.blocked"));
            } else {
                await unblockUser(record.id);
                message.success(t("ui.allLearners.unblocked"));
            }
            fetchUsers();
        } catch (err) {
            message.error(t("ui.allLearners.action_failed") + (err.response?.data?.message || err.message));
        }
    };

    const columns = [
        {
            title: t("ui.allLearners.name"),
            dataIndex: 'name',
            key: 'name',
            sorter: (a, b) => (a.name ?? '').localeCompare(b.name ?? ''),
        },
        {
            title: t("ui.allLearners.role"),
            dataIndex: 'role',
            key: 'role',
            render: role => (
                <Tag color="blue">
                    {role ? role.toString().toUpperCase() : 'UNKNOWN'}
                </Tag>
            ),
            // ✅ FIX: removed 'platform_owner' filter option — backend no longer returns them
            filters: [
                { text: t("ui.allLearners.student"), value: 'student' },
                { text: t("ui.allLearners.teacher"), value: 'teacher' },
                { text: t("ui.common.admin"), value: 'admin' },
                { text: t("ui.common.super_admin"), value: 'super_admin' },
            ],
            onFilter: (value, record) => {
                const role = (record.role ?? '').toString().toLowerCase();
                return role === value;
            },
        },
        {
            title: t("ui.allLearners.institution"),
            dataIndex: 'institution_name',
            key: 'institution_name',
            sorter: (a, b) => (a.institution_name ?? '').localeCompare(b.institution_name ?? ''),
        },
        {
            title: t("ui.allLearners.email"),
            dataIndex: 'email',
            key: 'email',
        },
        {
            title: t("ui.allLearners.phone"),
            dataIndex: 'phone',
            key: 'phone',
        },
        {
            title: t("ui.allLearners.status"),
            dataIndex: 'is_active',
            key: 'is_active',
            render: isActive => (
                <Tag color={isActive ? 'green' : 'red'}>
                    {isActive ? 'Active' : 'Inactive'}
                </Tag>
            ),
        },
        {
            title: t("ui.allLearners.action"),
            key: 'action',
            render: (_, record) => (
                <Space>
                    <Button
                        type={record.is_active ? 'default' : 'primary'}
                        danger={record.is_active}
                        icon={record.is_active ? <StopOutlined /> : <CheckCircleOutlined />}
                        size="small"
                        onClick={() => handleBlock(record)}
                        disabled={record.role === 'platform_owner'}
                    >
                        {record.is_active ? 'Block' : 'Unblock'}
                    </Button>
                    <Popconfirm
                        title={t("ui.allLearners.delete_confirm")}
                        description={t("ui.allLearners.cannot_undo")}
                        onConfirm={() => handleDelete(record.id)}
                        okText={t("ui.allLearners.yes")}
                        cancelText={t("ui.allLearners.no")}
                        disabled={record.role === 'platform_owner'}
                    >
                        <Button
                            danger
                            icon={<DeleteOutlined />}
                            size="small"
                            // ✅ FIX: disable during in-flight delete to prevent double-submit
                            loading={deletingId === record.id}
                            disabled={record.role === 'platform_owner' || deletingId === record.id}
                        >
                            Delete
                        </Button>
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <div style={{ padding: isMobile ? '0 8px' : '0' }}>
            <div style={{ marginBottom: 24 }}>
                <Title level={2} style={{ fontSize: isMobile ? '20px' : '30px' }}>
                    Global User Management
                </Title>
                <Text type="secondary">Manage all users across the platform (Platform Owner View).</Text>
                <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
                    <Segmented
                        value={kind}
                        onChange={setKind}
                        style={{ maxWidth: '100%', overflowX: 'auto' }}
                        options={[
                            { value: 'SCHOOL', label: `${s('schools')} (${kindCount('SCHOOL')})` },
                            { value: 'CENTER', label: `${s('centers')} (${kindCount('CENTER')})` },
                            { value: 'INDIVIDUAL', label: `${s('individual')} (${kindCount('INDIVIDUAL')})` },
                        ]}
                    />
                    <Segmented
                        value={roleGroup}
                        onChange={setRoleGroup}
                        size="small"
                        style={{ maxWidth: '100%', overflowX: 'auto' }}
                        options={Object.keys(ROLE_GROUPS).map(g => ({ value: g, label: `${s(g)} (${roleCount(g)})` }))}
                    />
                    <Input
                        placeholder={t("ui.allLearners.search_ph")}
                        prefix={<SearchOutlined />}
                        style={{ width: isMobile ? '100%' : 400 }}
                        value={searchText}
                        onChange={handleSearch}
                    />
                </div>
            </div>
            <Table
                columns={columns.map(col => ({
                    ...col,
                    responsive:
                        col.key === 'name' || col.key === 'action'
                            ? ['xs', 'sm', 'md', 'lg', 'xl']
                            : col.key === 'role' || col.key === 'institution_name'
                                ? ['sm', 'md', 'lg', 'xl']
                                : ['md', 'lg', 'xl'],
                }))}
                dataSource={filteredUsers}
                rowKey="id"
                loading={loading}
                pagination={{ pageSize: 15 }}
                scroll={{ x: 1000 }}
            />
        </div>
    );
};

export default AllLearners;
