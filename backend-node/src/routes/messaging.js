/** /messaging — private and group conversations (group chats are created and joined automatically). */
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, hydrate, hydrateAll, insert, insertMany, update, enumValue, where, transaction } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, optInt, validateBody } from "../lib/params.js";
import { logger } from "../lib/logger.js";
import { requireUser } from "../middleware/auth.js";
import { isTeacher, isAdminOrHigher, isPlatformOwner } from "../lib/permissions.js";

const router = createRouter();
router.use(requireUser);

const PRIVATE = () => enumValue("conversations", "type", "private");
const GROUP = () => enumValue("conversations", "type", "group");
const notDeleted = (alias = "m") => (b) => b.where(`${alias}.is_deleted`, where("messages", { is_deleted: false }).is_deleted).orWhereNull(`${alias}.is_deleted`);
const name = (u) => (u ? `${u.first_name} ${u.last_name || ""}`.trim() : null);

async function createGroupConversation(groupId) {
  const group = await findById("groups", groupId);
  if (!group) throw notFound("Group not found");
  return transaction(async (trx) => {
    const conv = await insert("conversations", { type: "group", group_id: groupId }, trx);
    const ids = new Set();
    if (group.teacher_id) ids.add(group.teacher_id);
    for (const s of await trx("group_students").where("group_id", groupId).select("student_id")) ids.add(s.student_id);
    if (group.institution_id) {
      for (const a of await trx("users").where({ role: "super_admin", institution_id: group.institution_id }).select("id")) ids.add(a.id);
    }
    await insertMany("conversation_participants", [...ids].map((user_id) => ({ conversation_id: conv.id, user_id })), trx);
    return conv;
  });
}

async function participantOf(conversationId, userId) {
  return findOne("conversation_participants", { conversation_id: conversationId, user_id: userId });
}

async function requireParticipant(conversationId, userId) {
  const p = await participantOf(conversationId, userId);
  if (!p) throw forbidden("Not a participant of this conversation");
  return p;
}

async function unreadCount(conversationId, userId) {
  const p = await participantOf(conversationId, userId);
  if (!p) return 0;
  let q = db("messages as m").where("m.conversation_id", conversationId).whereNot("m.sender_id", userId).where(notDeleted());
  if (p.last_read_at) q = q.where("m.created_at", ">", new Date(p.last_read_at));
  return Number((await q.count({ c: "*" }).first())?.c || 0);
}

async function lastMessage(conversationId) {
  const row = await db("messages as m")
    .leftJoin("users as u", "u.id", "m.sender_id")
    .where("m.conversation_id", conversationId)
    .where(notDeleted())
    .orderBy("m.created_at", "desc")
    .orderBy("m.id", "desc")
    .first("m.*", "u.first_name", "u.last_name");
  return row ? hydrate("messages", row) : null;
}

/** Group chats the user belongs in exist, and the user is a participant of each. */
async function syncGroupChats(user) {
  let groupIds = [];
  if (user.role === "student") {
    groupIds = (await db("group_students").where("student_id", user.id).select("group_id")).map((r) => r.group_id);
  } else if (isTeacher(user)) {
    let q = db("groups").where("teacher_id", user.id);
    if (user.institution_id) q = q.where("institution_id", user.institution_id);
    groupIds = (await q.select("id")).map((r) => r.id);
  } else if (isAdminOrHigher(user) && user.institution_id) {
    groupIds = (await db("groups").where("institution_id", user.institution_id).select("id")).map((r) => r.id);
  }
  for (const gid of groupIds) {
    const conv = await db("conversations").where({ type: GROUP(), group_id: gid }).first("id");
    try {
      if (!conv) await createGroupConversation(gid);
      else if (!(await participantOf(conv.id, user.id))) await insert("conversation_participants", { conversation_id: conv.id, user_id: user.id });
    } catch (err) {
      logger.warn(`Group chat sync failed for group ${gid}: ${err.message}`);
    }
  }
}

router.get("/unread-count", async (req) => {
  const row = await db("messages as m")
    .join("conversation_participants as p", "p.conversation_id", "m.conversation_id")
    .where("p.user_id", req.user.id)
    .whereNot("m.sender_id", req.user.id)
    .where(notDeleted())
    .where((b) => b.whereNull("p.last_read_at").orWhereRaw("m.created_at > p.last_read_at"))
    .count({ c: "m.id" })
    .first();
  return { unread_count: Number(row?.c || 0) };
});

async function listConversations(req) {
  const me = req.user;
  await syncGroupChats(me);
  const convs = hydrateAll(
    "conversations",
    await db("conversations as c").join("conversation_participants as p", "p.conversation_id", "c.id").where("p.user_id", me.id).select("c.*")
  );
  const out = [];
  for (const conv of convs) {
    const last = await lastMessage(conv.id);
    const base = {
      id: conv.id,
      type: conv.type,
      display_avatar: null,
      last_message: last?.content ?? null,
      last_message_time: last?.created_at ?? conv.created_at,
      last_message_sender: last ? (last.first_name != null ? `${last.first_name} ${last.last_name}` : "System") : null,
      unread_count: await unreadCount(conv.id, me.id),
    };
    if (conv.type === "group") {
      const g = await db("groups as g").leftJoin("subjects as s", "s.id", "g.subject_id").where("g.id", conv.group_id).first("g.id", "g.name", "s.name as subject_name");
      if (!g) continue;
      const count = Number((await db("conversation_participants").where("conversation_id", conv.id).count({ c: "*" }).first())?.c || 0);
      out.push({ ...base, display_name: g.subject_name ? `${g.name} (${g.subject_name})` : g.name, group_id: g.id, participant_count: count });
    } else {
      const other = await db("conversation_participants as p").leftJoin("users as u", "u.id", "p.user_id").where("p.conversation_id", conv.id).whereNot("p.user_id", me.id).first("u.first_name", "u.last_name", "u.avatar");
      if (!other) continue;
      out.push({ ...base, display_name: other.first_name != null ? name(other) : "Deleted User", display_avatar: other.avatar ?? null, group_id: null, participant_count: 2 });
    }
  }
  // Most recent activity first
  out.sort((a, b) => String(b.last_message_time || "").localeCompare(String(a.last_message_time || "")));
  return out;
}
router.get("/conversations", listConversations);

/**
 * People the user can start a private chat with, mapped to the groups/classes that connect them.
 * - student: the teachers of their groups and of their school class
 * - teacher: the students of their groups and of the classes they teach
 * - parent: their children's teachers and the institution's admins
 * - admin roles: everyone active in their institution
 */
async function contactLinks(user) {
  const links = new Map();
  const add = (id, label) => {
    if (!id || id === user.id) return;
    if (!links.has(id)) links.set(id, new Set());
    if (label) links.get(id).add(label);
  };
  const activeGs = (b) => b.where("gs.is_active", true).orWhereNull("gs.is_active");

  if (user.role === "student") {
    const groups = await db("groups as g").join("group_students as gs", "gs.group_id", "g.id")
      .where("gs.student_id", user.id).where(activeGs).select("g.teacher_id", "g.name");
    groups.forEach((g) => add(g.teacher_id, g.name));
    const classes = await db("school_classes as c").join("enrollments as e", "e.school_class_id", "c.id")
      .where("e.student_id", user.id).where("e.status", "active").select("c.id", "c.name", "c.homeroom_teacher_id");
    for (const c of classes) {
      add(c.homeroom_teacher_id, c.name);
      const teachers = await db("timetables").where("school_class_id", c.id).distinct("teacher_id");
      teachers.forEach((t) => add(t.teacher_id, c.name));
    }
  } else if (isTeacher(user)) {
    const rows = await db("groups as g").join("group_students as gs", "gs.group_id", "g.id")
      .where("g.teacher_id", user.id).where(activeGs).select("gs.student_id", "g.name");
    rows.forEach((r) => add(r.student_id, r.name));
    const classNames = new Map();
    (await db("school_classes").where("homeroom_teacher_id", user.id).select("id", "name")).forEach((c) => classNames.set(c.id, c.name));
    (await db("school_classes as c").join("timetables as t", "t.school_class_id", "c.id").where("t.teacher_id", user.id).distinct("c.id", "c.name"))
      .forEach((c) => classNames.set(c.id, c.name));
    if (classNames.size) {
      const enrolled = await db("enrollments").whereIn("school_class_id", [...classNames.keys()]).where("status", "active").select("student_id", "school_class_id");
      enrolled.forEach((e) => add(e.student_id, classNames.get(e.school_class_id)));
    }
  } else if (user.role === "parent") {
    const childIds = (await db("parent_students").where("parent_id", user.id).select("student_id")).map((r) => r.student_id);
    if (childIds.length) {
      const groups = await db("groups as g").join("group_students as gs", "gs.group_id", "g.id")
        .whereIn("gs.student_id", childIds).where(activeGs).select("g.teacher_id", "g.name");
      groups.forEach((g) => add(g.teacher_id, g.name));
    }
    if (user.institution_id) {
      const staff = await db("users").where("institution_id", user.institution_id).where(where("users", { is_active: true })).select("id", "role", "is_super_admin");
      staff.filter((u) => isAdminOrHigher(u)).forEach((u) => add(u.id, ""));
    }
  } else if (isAdminOrHigher(user) && user.institution_id) {
    const everyone = await db("users").where("institution_id", user.institution_id).where(where("users", { is_active: true })).select("id");
    everyone.forEach((u) => add(u.id, ""));
  }
  return links;
}

router.get("/contacts", async (req) => {
  const links = await contactLinks(req.user);
  if (!links.size) return [];
  let q = db("users").whereIn("id", [...links.keys()]).where(where("users", { is_active: true }));
  const search = String(req.query.q || "").trim();
  if (search) {
    const like = `%${search}%`;
    q = q.where((b) => b.where("first_name", "like", like).orWhere("last_name", "like", like));
  }
  const users = await q.orderBy("first_name").orderBy("last_name").limit(200).select("id", "first_name", "last_name", "role", "avatar");
  return users.map((u) => ({
    id: u.id,
    name: name(u) || `#${u.id}`,
    role: u.role,
    avatar: u.avatar ?? null,
    groups: [...links.get(u.id)].filter(Boolean).sort(),
  }));
});

/** Find or create the private conversation with another user of the same institution. */
router.post("/conversations/private", async (req) => {
  const { participant_id } = validateBody(req.body, { participant_id: "int" });
  const otherId = Number(participant_id);
  if (otherId === req.user.id) throw badRequest("Cannot create conversation with yourself");
  const other = await findById("users", otherId);
  if (!other) throw notFound("User not found");
  if (!isPlatformOwner(req.user) && !isPlatformOwner(other) && req.user.institution_id !== other.institution_id) {
    throw forbidden("Cannot start a conversation with users from a different institution");
  }

  const existing = await db("conversations as c")
    .where("c.type", PRIVATE())
    .whereIn("c.id", db("conversation_participants").where("user_id", req.user.id).select("conversation_id"))
    .whereIn("c.id", db("conversation_participants").where("user_id", otherId).select("conversation_id"))
    .first("c.id");
  let conv;
  if (existing) conv = await findById("conversations", existing.id);
  else {
    conv = await transaction(async (trx) => {
      const c = await insert("conversations", { type: "private" }, trx);
      await insertMany("conversation_participants", [{ conversation_id: c.id, user_id: req.user.id }, { conversation_id: c.id, user_id: otherId }], trx);
      return c;
    });
  }
  return { id: conv.id, type: conv.type, group_id: null, group_info: null, participants: [], unread_count: await unreadCount(conv.id, req.user.id), created_at: conv.created_at, updated_at: conv.updated_at };
});

router.get("/conversations/:conversationId", async (req) => {
  const id = intParam(req.params.conversationId, "conversation_id");
  await requireParticipant(id, req.user.id);
  const conv = await findById("conversations", id);
  if (!conv) throw notFound("Conversation not found");
  const last = await lastMessage(id);
  let groupInfo = null;
  if (conv.type === "group" && conv.group_id) {
    const g = await db("groups as g")
      .leftJoin("subjects as s", "s.id", "g.subject_id")
      .leftJoin("users as t", "t.id", "g.teacher_id")
      .where("g.id", conv.group_id)
      .first("g.id", "g.name", "s.name as subject_name", "t.first_name", "t.last_name");
    if (g) {
      const count = Number((await db("group_students").where("group_id", g.id).count({ c: "*" }).first())?.c || 0);
      groupInfo = { group_id: g.id, group_name: g.name, subject_name: g.subject_name || "", teacher_name: g.first_name != null ? `${g.first_name} ${g.last_name}` : "", student_count: count };
    }
  }
  return {
    id: conv.id,
    type: conv.type,
    group_id: conv.group_id ?? null,
    group_info: groupInfo,
    participants: [],
    last_message: last?.content ?? null,
    last_message_time: last?.created_at ?? null,
    last_message_sender: last && last.first_name != null ? `${last.first_name} ${last.last_name}` : null,
    unread_count: await unreadCount(id, req.user.id),
    created_at: conv.created_at,
    updated_at: conv.updated_at,
  };
});

const messageOut = (m) => ({
  id: m.id,
  conversation_id: m.conversation_id,
  sender_id: m.sender_id,
  sender_name: m.first_name != null ? `${m.first_name} ${m.last_name}` : null,
  sender_role: m.sender_role ?? null,
  content: m.content,
  created_at: m.created_at,
  edited_at: m.edited_at ?? null,
  is_deleted: Boolean(m.is_deleted),
});

router.get("/conversations/:conversationId/messages", async (req) => {
  const id = intParam(req.params.conversationId, "conversation_id");
  const p = await requireParticipant(id, req.user.id);
  const limit = Math.min(optInt(req.query.limit) ?? 50, 200);
  let q = db("messages as m").leftJoin("users as u", "u.id", "m.sender_id").where("m.conversation_id", id).where(notDeleted());
  const before = optInt(req.query.before_id);
  if (before) q = q.where("m.id", "<", before);
  const rows = await q.orderBy("m.created_at", "desc").orderBy("m.id", "desc").limit(limit).select("m.*", "u.first_name", "u.last_name", "u.role as sender_role");
  await update("conversation_participants", { id: p.id }, { last_read_at: new Date() });
  return hydrateAll("messages", rows).reverse().map(messageOut);
});

router.post("/conversations/:conversationId/messages", async (req) => {
  const id = intParam(req.params.conversationId, "conversation_id");
  const p = await requireParticipant(id, req.user.id);
  const { content } = validateBody(req.body, { content: "string" });
  if (!content.trim()) throw badRequest("Message cannot be empty");
  const now = new Date();
  const m = await transaction(async (trx) => {
    const msg = await insert("messages", { conversation_id: id, sender_id: req.user.id, content, is_deleted: false }, trx);
    await update("conversations", { id }, { updated_at: now }, trx);
    await update("conversation_participants", { id: p.id }, { last_read_at: now }, trx);
    return msg;
  });
  return messageOut({ ...m, first_name: req.user.first_name, last_name: req.user.last_name, sender_role: req.user.role });
});

router.post("/groups/:groupId/conversation", async (req) => {
  const groupId = intParam(req.params.groupId, "group_id");
  const group = await findById("groups", groupId);
  if (!group) throw notFound("Group not found");
  const groupAdmin = isAdminOrHigher(req.user) && req.user.institution_id === group.institution_id;
  if (!groupAdmin && group.teacher_id !== req.user.id) throw forbidden("Only admin or group teacher can create group chat");
  if (await db("conversations").where({ type: GROUP(), group_id: groupId }).first("id")) throw badRequest("Group chat already exists");
  const conv = await createGroupConversation(groupId);
  return { id: conv.id, type: conv.type, group_id: conv.group_id, group_info: null, participants: [], unread_count: 0, created_at: conv.created_at, updated_at: conv.updated_at };
});

export default router;
export { listConversations };
