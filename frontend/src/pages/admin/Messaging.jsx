import React, { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import {
  Card,
  Input,
  Button,
  List,
  Avatar,
  Space,
  Badge,
  Typography,
  Divider,
  Empty,
  Select,
  Row,
  Col,
  Tag,
  Spin,
  Modal,
  Grid,
  message as antMessage,
} from "antd";
import {
  SendOutlined,
  SearchOutlined,
  MessageOutlined,
  FilterOutlined,
  TeamOutlined,
  UserOutlined,
  PlusOutlined,
  ArrowLeftOutlined,
} from "@ant-design/icons";
import axiosClient from "../../api/axiosClient";
import MyPageHeader from "../../components/PageHeader";
import { getCurrentUser } from "../../api/auth";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { useTranslation } from 'react-i18next';

dayjs.extend(relativeTime);

const { TextArea } = Input;
const { Text } = Typography;
const { Option } = Select;
const { useBreakpoint } = Grid;

export default function Messaging() {
  const { t } = useTranslation();
  const [conversations, setConversations] = useState([]);
  const [messages, setMessages] = useState([]);
  const [selectedChat, setSelectedChat] = useState(null);
  const [messageText, setMessageText] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterType, setFilterType] = useState("all"); // all, private, group
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [newChatModal, setNewChatModal] = useState(false);
  const [users, setUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const messagesEndRef = useRef(null);
  const currentUser = getCurrentUser();
  const screens = useBreakpoint();
  const isMobile = !screens.md;

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const fetchConversations = async () => {
    setLoading(true);
    try {
      const response = await axiosClient.get("/messaging/conversations");
      setConversations(response.data);
    } catch (error) {
      console.error("Failed to fetch conversations:", error);
      antMessage.error(t("ui.messaging.suhbatlar_yuklanmadi"));
    } finally {
      setLoading(false);
    }
  };

  const fetchMessages = async (conversationId) => {
    try {
      const response = await axiosClient.get(
        `/messaging/conversations/${conversationId}/messages`
      );
      setMessages(response.data);
      setTimeout(scrollToBottom, 100);
    } catch (error) {
      console.error("Failed to fetch messages:", error);
      antMessage.error(t("ui.messaging.xabarlar_yuklanmadi"));
    }
  };

  const fetchUsers = async () => {
    try {
      // People this role may message (admins: whole institution; parents/teachers: their own contacts)
      const { data } = await axiosClient.get("/messaging/contacts");
      setUsers(data.filter((user) => user.id !== currentUser.id));
    } catch (error) {
      console.error("Failed to fetch users:", error);
    }
  };

  useEffect(() => {
    fetchConversations();
    // Auto-refresh every 10 seconds
    const interval = setInterval(fetchConversations, 10000);
    return () => clearInterval(interval);
  }, []);

  // START: Handle pre-enrollment chat request or ?chatUser param
  const location = useLocation();
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const queryChatUser = searchParams.get('chatUser');
    const stateChatUser = location.state?.startChatWith;

    const targetUserId = queryChatUser || stateChatUser;

    if (targetUserId && currentUser && parseInt(targetUserId) !== currentUser.id) {
      // Start private chat immediately
      const startChat = async () => {
        try {
          const response = await axiosClient.post("/messaging/conversations/private", {
            participant_id: parseInt(targetUserId),
          });

          fetchConversations();

          // Force select after delay to ensure it's in list (or we can just set it)
          setTimeout(() => {
            // Optimistically set the chat data from response if conversations state isn't updated yet
            // This ensures immediate feedback
            setSelectedChat(response.data);
          }, 500);

        } catch (error) {
          console.error("Failed to start auto-chat:", error);
          // If it fails (e.g. self-chat), handle gracefully
          if (error.response?.status !== 400) {
            antMessage.error(t("ui.messaging.chat_ochilmadi"));
          }
        }
      };

      // Check if we already have this conversation loaded
      // This implementation always calls 'private' endpoint which handles "get or create"
      startChat();
    }
  }, [location.state, location.search]);
  // END: Handle chat request

  useEffect(() => {
    if (selectedChat) {
      fetchMessages(selectedChat.id);
      // Auto-refresh messages every 5 seconds
      const interval = setInterval(() => {
        fetchMessages(selectedChat.id);
      }, 5000);
      return () => clearInterval(interval);
    }
  }, [selectedChat]);

  const handleSelectChat = (conversation) => {
    setSelectedChat(conversation);
  };

  // Mobile: go back to conversation list
  const handleMobileBack = () => {
    setSelectedChat(null);
  };

  const handleSendMessage = async () => {
    if (!messageText.trim() || !selectedChat) return;

    setSending(true);
    try {
      await axiosClient.post(
        `/messaging/conversations/${selectedChat.id}/messages`,
        {
          content: messageText,
        }
      );

      setMessageText("");
      fetchMessages(selectedChat.id);
      fetchConversations();
    } catch (error) {
      console.error("Failed to send message:", error);
      antMessage.error(t("ui.messaging.yuborilmadi"));
    } finally {
      setSending(false);
    }
  };

  const handleStartPrivateChat = async () => {
    if (!selectedUserId) {
      antMessage.warning(t("ui.messaging.foydalanuvchi_tanlang"));
      return;
    }

    try {
      const response = await axiosClient.post(
        "/messaging/conversations/private",
        {
          participant_id: selectedUserId,
        }
      );

      setNewChatModal(false);
      fetchConversations();

      // Find and select the new conversation
      setTimeout(() => {
        const newConv = conversations.find(c => c.id === response.data.id);
        if (newConv) {
          setSelectedChat(newConv);
        }
      }, 500);

      antMessage.success(t("ui.messaging.chat_boshlandi"));
    } catch (error) {
      console.error("Failed to start chat:", error);
      antMessage.error(t("ui.messaging.chat_boshlanmadi"));
    }
  };

  const getConversationIcon = (type) => {
    return type === "group" ? <TeamOutlined /> : <UserOutlined />;
  };

  const getConversationColor = (type) => {
    return type === "group" ? "purple" : "blue";
  };

  const filteredConversations = conversations.filter((conv) => {
    const matchesSearch = conv.display_name
      ?.toLowerCase()
      .includes(searchTerm.toLowerCase());

    const matchesType =
      filterType === "all" || conv.type === filterType;

    return matchesSearch && matchesType;
  });

  const groupChats = conversations.filter((c) => c.type === "group");
  const privateChats = conversations.filter((c) => c.type === "private");

  // On mobile show only ONE panel at a time
  const showConvList = !isMobile || !selectedChat;
  const showChatWindow = !isMobile || !!selectedChat;

  return (
    // pn-fill: exactly the screen under the top bar (panel.css), so the page itself never scrolls;
    // the conversation list and the message thread scroll inside their cards
    <div className="messaging-container pn-fill" style={{
      background: "transparent",
      display: 'flex',
      flexDirection: 'column',
      minHeight: 0,
    }}>
      {!isMobile && (
        <MyPageHeader
          title={t("ui.messaging.sarlavha")}
          subTitle={t("ui.messaging.tavsif")}
          extra={
            <Space>
              <Tag icon={<TeamOutlined />} color="purple">
                {groupChats.length} Groups
              </Tag>
              <Tag icon={<UserOutlined />} color="blue">
                {privateChats.length} Private
              </Tag>
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => {
                  setNewChatModal(true);
                  fetchUsers();
                }}
              >
                {t("ui.messaging.yangi_chat_tugma")}
              </Button>
            </Space>
          }
        />
      )}

      <Row gutter={isMobile ? 0 : 16} style={{ flex: 1, minHeight: 0 }}>
        {/* Conversations List — hidden on mobile when a chat is open */}
        {showConvList && (
          <Col xs={24} md={8} style={{ height: "100%" }}>
            <Card
              title={
                <Space style={{ width: "100%", justifyContent: "space-between" }}>
                  <span>
                    <MessageOutlined /> {t("ui.messaging.suhbatlar")}
                  </span>
                  <Badge
                    count={conversations.filter((c) => c.unread_count > 0).length}
                  />
                </Space>
              }
              styles={{
                body: {
                  padding: 0,
                  flex: 1,
                  minHeight: 0,
                  display: "flex",
                  flexDirection: "column",
                  overflow: "hidden",
                }
              }}
              style={{ height: "100%", display: "flex", flexDirection: "column" }}
            >
              {/* Mobile: New Chat button */}
              {isMobile && (
                <div style={{ padding: '8px 16px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text strong>{t("ui.messaging.suhbatlar")}</Text>
                  <Button size="small" type="primary" icon={<PlusOutlined />} onClick={() => { setNewChatModal(true); fetchUsers(); }}>{t("ui.messaging.yangi")}</Button>
                </div>
              )}
              <div
                style={{
                  padding: "12px 16px",
                  borderBottom: "1px solid #f0f0f0",
                }}
              >
                <Input
                  placeholder={t("ui.messaging.qidirish")}
                  prefix={<SearchOutlined />}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{ marginBottom: 8 }}
                />
                <Select
                  value={filterType}
                  onChange={setFilterType}
                  style={{ width: "100%" }}
                  suffixIcon={<FilterOutlined />}
                >
                  <Option value="all">{t("ui.messaging.all")}</Option>
                  <Option value="group">
                    <TeamOutlined /> {t("ui.messaging.groups")}
                  </Option>
                  <Option value="private">
                    <UserOutlined /> {t("ui.messaging.private")}
                  </Option>
                </Select>
              </div>

              {/* Conversations */}
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
                {loading ? (
                  <div style={{ textAlign: "center", padding: 40 }}>
                    <Spin />
                  </div>
                ) : filteredConversations.length === 0 ? (
                  <Empty description={t("ui.messaging.suhbat_yoq")} style={{ marginTop: 60 }} />
                ) : (
                  <List
                    dataSource={filteredConversations}
                    renderItem={(conv) => (
                      <List.Item
                        onClick={() => handleSelectChat(conv)}
                        style={{
                          cursor: "pointer",
                          padding: "12px 16px",
                          background:
                            selectedChat?.id === conv.id
                              ? "var(--pn-indigo-tint)"
                              : "transparent",
                          borderLeft:
                            selectedChat?.id === conv.id
                              ? "3px solid #4F46E5"
                              : "3px solid transparent",
                        }}
                      >
                        <List.Item.Meta
                          avatar={
                            <Badge count={conv.unread_count || 0}>
                              <Avatar
                                style={{
                                  backgroundColor: getConversationColor(conv.type),
                                }}
                                icon={getConversationIcon(conv.type)}
                              >
                                {!getConversationIcon(conv.type) &&
                                  conv.display_name?.charAt(0).toUpperCase()}
                              </Avatar>
                            </Badge>
                          }
                          title={
                            <Space>
                              <span
                                style={{
                                  fontWeight: conv.unread_count > 0 ? 600 : 400,
                                }}
                              >
                                {conv.display_name || t("ui.messaging.nomalum")}
                              </span>
                              <Tag
                                color={getConversationColor(conv.type)}
                                style={{ fontSize: 10 }}
                              >
                                {conv.type === "group" ? t("ui.messaging.guruh") : t("ui.messaging.shaxsiy")}
                              </Tag>
                              {conv.type === "group" && (
                                <Tag style={{ fontSize: 10 }}>
                                  {conv.participant_count} members
                                </Tag>
                              )}
                            </Space>
                          }
                          description={
                            <div>
                              <Text
                                ellipsis
                                style={{
                                  color: conv.unread_count > 0 ? "#000" : "#999",
                                  fontWeight: conv.unread_count > 0 ? 500 : 400,
                                }}
                              >
                                {conv.last_message_sender && (
                                  <span style={{ fontWeight: 600 }}>
                                    {conv.last_message_sender}:{" "}
                                  </span>
                                )}
                                {conv.last_message || t("ui.messaging.xabar_yoq")}
                              </Text>
                              <div
                                style={{
                                  fontSize: 11,
                                  color: "#999",
                                  marginTop: 4,
                                }}
                              >
                                {conv.last_message_time
                                  ? dayjs(conv.last_message_time).fromNow()
                                  : ""}
                              </div>
                            </div>
                          }
                        />
                      </List.Item>
                    )}
                  />
                )}
              </div>
            </Card>
          </Col>
        )}

        {/* Chat Window — hidden on mobile when no chat selected */}
        {showChatWindow && (
          <Col xs={24} md={16} style={{ height: "100%" }}>
            <Card
              title={
                selectedChat ? (
                  <Space>
                    {isMobile && (
                      <Button
                        type="text"
                        icon={<ArrowLeftOutlined />}
                        onClick={handleMobileBack}
                        style={{ padding: '0 4px', marginRight: 4 }}
                      />
                    )}
                    <Avatar
                      style={{ backgroundColor: getConversationColor(selectedChat.type) }}
                      icon={getConversationIcon(selectedChat.type)}
                    />
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {selectedChat.display_name || t("ui.messaging.nomalum")}
                      </div>
                      <Space size={4}>
                        <Tag color={getConversationColor(selectedChat.type)} style={{ fontSize: 10 }}>
                          {selectedChat.type === "group" ? t("ui.messaging.guruh_suhbati") : t("ui.messaging.shaxsiy_suhbat")}
                        </Tag>
                        {selectedChat.type === "group" && (
                          <Tag style={{ fontSize: 10 }}>{selectedChat.participant_count} a'zo</Tag>
                        )}
                      </Space>
                    </div>
                  </Space>
                ) : (
                  <span>{t("ui.messaging.suhbat_tanlang")}</span>
                )
              }
              styles={{
                body: {
                  padding: 0,
                  flex: 1,
                  minHeight: 0,
                  display: "flex",
                  flexDirection: "column",
                }
              }}
              style={{ height: '100%', display: 'flex', flexDirection: 'column', borderRadius: isMobile ? 0 : undefined }}
            >
              {selectedChat ? (
                <>
                  {/* Messages Area */}
                  <div
                    style={{
                      flex: 1,
                      overflowY: "auto",
                      padding: "16px",
                      background: "var(--pn-surface-2)",
                    }}
                  >
                    {messages.length === 0 ? (
                      <Empty
                        description={t("ui.messaging.xabar_yoq")}
                        style={{ marginTop: 100 }}
                      />
                    ) : (
                      messages.map((msg) => {
                        const isCurrentUser = msg.sender_id == currentUser.id;
                        return (
                          <div
                            key={msg.id}
                            style={{
                              display: "flex",
                              justifyContent: isCurrentUser
                                ? "flex-end"
                                : "flex-start",
                              marginBottom: 16,
                            }}
                          >
                            <div
                              style={{
                                maxWidth: "70%",
                                padding: "10px 14px",
                                borderRadius: 12,
                                background: isCurrentUser ? "var(--pn-indigo)" : "var(--pn-surface)",
                                color: isCurrentUser ? "#fff" : "var(--pn-text)",
                                boxShadow: "0 1px 2px rgba(0,0,0,0.1)",
                              }}
                            >
                              {!isCurrentUser && selectedChat.type === "group" && (
                                <Text
                                  strong
                                  style={{
                                    fontSize: 12,
                                    color: "#4F46E5",
                                    display: "block",
                                    marginBottom: 4,
                                  }}
                                >
                                  {msg.sender_name}
                                  {msg.sender_role && (
                                    <Tag
                                      size="small"
                                      style={{ marginLeft: 4, fontSize: 10 }}
                                    >
                                      {msg.sender_role}
                                    </Tag>
                                  )}
                                </Text>
                              )}
                              <div style={{ wordBreak: "break-word", whiteSpace: "pre-wrap" }}>
                                {msg.content}
                              </div>
                              <div
                                style={{
                                  fontSize: 11,
                                  opacity: 0.7,
                                  marginTop: 4,
                                  textAlign: "right",
                                }}
                              >
                                {dayjs(msg.created_at).format("HH:mm")}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={messagesEndRef} />
                  </div>

                  {/* Message Input — fixed above bottom nav on mobile */}
                  <Divider style={{ margin: 0 }} />
                  <div style={{
                    padding: isMobile ? '10px 12px' : '16px',
                    background: "var(--pn-surface)",
                    paddingBottom: isMobile ? 'calc(10px + env(safe-area-inset-bottom))' : '16px',
                  }}>
                    <Space.Compact style={{ width: "100%" }}>
                      <TextArea
                        value={messageText}
                        onChange={(e) => setMessageText(e.target.value)}
                        onPressEnter={(e) => {
                          if (!e.shiftKey) {
                            e.preventDefault();
                            handleSendMessage();
                          }
                        }}
                        placeholder={isMobile ? t("ui.messaging.xabar_yozing") : "Type a message... (Shift+Enter for new line)"}
                        autoSize={{ minRows: 1, maxRows: 4 }}
                        style={{ resize: "none" }}
                      />
                      <Button
                        type="primary"
                        icon={<SendOutlined />}
                        onClick={handleSendMessage}
                        loading={sending}
                        disabled={!messageText.trim()}
                      >
                        {!isMobile && t("ui.messaging.yuborish")}
                      </Button>
                    </Space.Compact>
                  </div>
                </>
              ) : (
                <Empty
                  description={t("ui.messaging.suhbat_tanlang_izoh")}
                  style={{ marginTop: 100 }}
                  image={
                    <MessageOutlined style={{ fontSize: 64, color: "#ccc" }} />
                  }
                />
              )}
            </Card>
          </Col>
        )}
      </Row>

      {/* New Private Chat Modal */}
      <Modal
        title={t("ui.messaging.yangi_chat")}
        open={newChatModal}
        onOk={handleStartPrivateChat}
        onCancel={() => {
          setNewChatModal(false);
          setSelectedUserId(null);
        }}
        okText={t("ui.messaging.chatni_boshlash")}
      >
        <div style={{ marginTop: 16 }}>
          <Text>{t("ui.messaging.foydalanuvchi_tanlang_izoh")}</Text>
          <Select
            showSearch
            style={{ width: "100%", marginTop: 8 }}
            placeholder={t("ui.messaging.foydalanuvchi_qidirish")}
            optionFilterProp="children"
            value={selectedUserId}
            onChange={setSelectedUserId}
            filterOption={(input, option) =>
              (option?.label ?? "").toLowerCase().includes(input.trim().toLowerCase())
            }
            notFoundContent={t("pub.chat.noMatches")}
          >
            {users.map((user) => (
              <Option
                key={user.id}
                value={user.id}
                label={[user.name, user.role, ...(user.groups || [])].join(" ")}
              >
                <Space>
                  <Avatar size="small">
                    {user.name?.charAt(0).toUpperCase()}
                  </Avatar>
                  <span>{user.name}</span>
                  <Tag size="small">{user.role}</Tag>
                </Space>
              </Option>
            ))}
          </Select>
        </div>
      </Modal>
    </div>
  );
}