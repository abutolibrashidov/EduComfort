import React, { useState, useEffect } from "react";
import { Button } from "antd";
import { HeartHandshake, MessagesSquare, UserRound } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import axiosClient from "../../api/axiosClient";
import { assetUrl } from "../../api/config";
import { getCurrentUser } from "../../api/auth";
import { DashCard, DashEmpty, DashHero, DashSkeleton, useDateFormat } from "../../components/panel/Dash";

export default function FamilyDashboard() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const fmt = useDateFormat();
    const user = getCurrentUser();
    const [children, setChildren] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        axiosClient.get("/auth/me/children")
            .then((res) => setChildren(Array.isArray(res.data) ? res.data : []))
            .catch((err) => console.error("Failed to fetch children:", err))
            .finally(() => setLoading(false));
    }, []);

    if (loading) return <DashSkeleton />;

    return (
        <div>
            <DashHero
                eyebrow={fmt(null, { weekday: "long", day: "numeric", month: "long" })}
                title={`${t("pub.panel.family.title")}${user?.first_name ? `, ${user.first_name}` : ""}`}
                sub={t("pub.panel.family.sub")}
                actions={<Button type="primary" icon={<MessagesSquare size={16} />} onClick={() => navigate("/parent/messages")}>{t("pub.panel.family.message")}</Button>}
            />

            {children.length === 0 ? (
                <DashCard>
                    <DashEmpty icon={HeartHandshake} title={t("pub.panel.family.empty")} sub={t("pub.panel.family.emptySub")} />
                </DashCard>
            ) : (
                <div className="dash-kids">
                    {children.map((child) => (
                        <section key={child.id} className="pn-card dash-kid">
                            <div className="dash-kid__head">
                                <span className="pn-avatar dash-kid__avatar">
                                    {child.avatar ? <img src={assetUrl(child.avatar)} alt="" /> : <UserRound size={26} aria-hidden="true" />}
                                </span>
                                <div>
                                    <h3>{child.first_name} {child.last_name}</h3>
                                    <div className="dash-kid__tags">
                                        {child.grade_level && <span className="dash-pill">{child.grade_level}</span>}
                                        {child.relationship && <span className="dash-pill dash-pill--muted">{child.relationship}</span>}
                                    </div>
                                </div>
                            </div>
                            <Button block icon={<MessagesSquare size={15} />} onClick={() => navigate("/parent/messages")}>
                                {t("pub.panel.family.message")}
                            </Button>
                        </section>
                    ))}
                </div>
            )}
        </div>
    );
}
