import React, { useState, useEffect } from "react";
import { Typography, Table, Button, Space, message, Select, Modal } from "antd";
import axiosClient from "../../api/axiosClient";
import PageHeader from "../../components/PageHeader";

import { useTranslation } from 'react-i18next';
const { Title } = Typography;
const { Option } = Select;

export default function RegistrarDashboard() {
    const { t } = useTranslation();
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(false);

    const fetchUnenrolled = async () => {
        try {
            setLoading(true);
            const res = await axiosClient.get("/admin/unenrolled-students");
            setData(res.data);
        } catch (err) {
            console.error(err);
            message.error(t("ui.registrarDashboard.load_failed"));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchUnenrolled();
    }, []);

    const columns = [
        {
            title: t("ui.registrarDashboard.first_name"),
            dataIndex: "first_name",
            key: "first_name",
        },
        {
            title: t("ui.registrarDashboard.last_name"),
            dataIndex: "last_name",
            key: "last_name",
        },
        {
            title: t("ui.registrarDashboard.phone"),
            dataIndex: "phone_number",
            key: "phone_number",
        },
        {
            title: t("ui.registrarDashboard.action"),
            key: "action",
            render: (_, record) => (
                <Space>
                    <Button type="primary" size="small" onClick={() => message.info(t("ui.registrarDashboard.coming_soon", { p1: record.first_name }))}>
                        Assign Grade
                    </Button>
                </Space>
            ),
        },
    ];

    return (
        <div>
            <PageHeader
                title={t("ui.registrarDashboard.title")}
                subtitle={t("ui.registrarDashboard.subtitle")}
            />

            <Table
                dataSource={data}
                columns={columns}
                rowKey="id"
                loading={loading}
                pagination={{ pageSize: 15 }}
                style={{ marginTop: "24px" }}
            />
        </div>
    );
}
