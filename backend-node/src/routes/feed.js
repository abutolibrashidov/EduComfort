/** /feed — institution news feed: posts, likes, comments, follows. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, remove, transaction } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt, paging, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isAdminOrHigher, isTeacher, isPlatformOwner } from "../lib/permissions.js";
import { saveUpload, uploader, extOf } from "../lib/storage.js";

const router = createRouter();
router.use(requireUser);

const MEDIA_EXTS = [".jpg", ".jpeg", ".png", ".gif", ".mp4", ".mov", ".webm"];

const postsQuery = () =>
  db("posts as p")
    .join("users as u", "u.id", "p.author_id")
    .leftJoin("institutions as i", "i.id", "p.institution_id")
    .select("p.*", "u.first_name", "u.last_name", "u.avatar", "u.role as author_role", "i.name as institution_name", "i.logo_url as institution_logo");

/** PostResponse for many posts, with the viewer's like/follow state and comment counts. */
async function formatPosts(rows, viewer) {
  const posts = hydrateAll("posts", rows);
  if (!posts.length) return [];
  const ids = posts.map((p) => p.id);
  const liked = new Set((await db("post_likes").where("user_id", viewer.id).whereIn("post_id", ids).select("post_id")).map((r) => r.post_id));
  const following = new Set((await db("user_follows").where("follower_id", viewer.id).whereIn("followed_id", posts.map((p) => p.author_id)).select("followed_id")).map((r) => r.followed_id));
  const comments = new Map((await db("comments").whereIn("post_id", ids).groupBy("post_id").select("post_id").count({ c: "*" })).map((r) => [r.post_id, Number(r.c)]));
  return posts.map((p) => ({
    id: p.id,
    content: p.content,
    image_url: p.image_url ?? null,
    author_name: `${p.first_name} ${p.last_name || ""}`.trim(),
    author_avatar: p.avatar ?? null,
    institution_name: p.institution_name ?? null,
    institution_logo: p.institution_logo ?? null,
    created_at: p.created_at,
    likes_count: p.likes_count || 0,
    is_liked: liked.has(p.id),
    is_following: following.has(p.author_id),
    author_id: p.author_id,
    author_role: p.author_role ?? null,
    comments_count: comments.get(p.id) || 0,
  }));
}

/** Posts are visible inside their own institution (the platform owner sees all). */
async function visiblePost(req, id) {
  const post = await findById("posts", id);
  if (!post) throw notFound("Post not found");
  if (!isPlatformOwner(req.user) && post.institution_id !== (req.user.institution_id ?? null)) throw notFound("Post not found");
  return post;
}

router.post("/posts", async (req, res) => {
  const u = req.user;
  if (!(isTeacher(u) || isAdminOrHigher(u))) throw forbidden("Only staff can create posts");
  const d = validateBody(req.body, { content: "string", image_url: "string?", institution_id: "int?" });
  const institutionId = d.institution_id != null ? Number(d.institution_id) : u.institution_id;
  if (institutionId && !isPlatformOwner(u) && u.institution_id !== institutionId) throw forbidden("Cannot post for another institution");
  const post = await insert("posts", { content: d.content, image_url: d.image_url ?? null, author_id: u.id, institution_id: institutionId, likes_count: 0 });
  return status(res, 201, (await formatPosts(await postsQuery().where("p.id", post.id), u))[0]);
});

router.post("/upload", uploader({ maxMb: 100 }).single("file"), async (req) => {
  if (!(isTeacher(req.user) || isAdminOrHigher(req.user))) throw forbidden("Not authorized");
  if (!req.file) throw validationError([["file", "Field required", "missing"]]);
  const ext = extOf(req.file.originalname);
  if (!MEDIA_EXTS.includes(ext)) throw badRequest("Invalid file type");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
  return { url: await saveUpload(req.file, "feed", { filename: `feed_${req.user.id}_${stamp}${ext}` }) };
});

router.get("/", async (req) => {
  const { skip, limit } = paging(req.query, { limit: 50, max: 200 });
  let q = postsQuery();
  if (!isPlatformOwner(req.user)) {
    q = req.user.institution_id ? q.where("p.institution_id", req.user.institution_id) : q.whereNull("p.institution_id");
  } else {
    const inst = optInt(req.query.institution_id);
    if (inst) q = q.where("p.institution_id", inst);
  }
  const author = optInt(req.query.user_id);
  if (author) q = q.where("p.author_id", author);
  return formatPosts(await q.orderBy("p.created_at", "desc").offset(skip).limit(limit), req.user);
});

router.post("/posts/:postId/comments", async (req) => {
  const post = await visiblePost(req, intParam(req.params.postId, "post_id"));
  const d = validateBody(req.body, { content: "string" });
  if (!d.content.trim()) throw badRequest("Comment cannot be empty");
  const c = await insert("comments", { post_id: post.id, user_id: req.user.id, content: d.content });
  return {
    id: c.id,
    content: c.content,
    created_at: c.created_at,
    user_id: req.user.id,
    user_name: `${req.user.first_name} ${req.user.last_name || ""}`.trim(),
    user_avatar: req.user.avatar ?? null,
  };
});

router.get("/posts/:postId/comments", async (req) => {
  const post = await visiblePost(req, intParam(req.params.postId, "post_id"));
  const rows = await db("comments as c").join("users as u", "u.id", "c.user_id").where("c.post_id", post.id).orderBy("c.created_at", "desc").select("c.*", "u.first_name", "u.last_name", "u.avatar");
  return hydrateAll("comments", rows).map((c) => ({
    id: c.id,
    content: c.content,
    created_at: c.created_at,
    user_id: c.user_id,
    user_name: `${c.first_name} ${c.last_name || ""}`.trim(),
    user_avatar: c.avatar ?? null,
  }));
});

router.post("/posts/:postId/like", async (req) => {
  const post = await visiblePost(req, intParam(req.params.postId, "post_id"));
  return transaction(async (trx) => {
    const existing = await findOne("post_likes", { post_id: post.id, user_id: req.user.id }, trx);
    if (existing) await trx("post_likes").where("id", existing.id).del();
    else await insert("post_likes", { post_id: post.id, user_id: req.user.id }, trx);
    // Recount instead of incrementing so concurrent likes stay consistent
    const count = Number((await trx("post_likes").where("post_id", post.id).count({ c: "*" }).first())?.c || 0);
    await trx("posts").where("id", post.id).update({ likes_count: count });
    return { liked: !existing, likes_count: count };
  });
});

router.post("/users/:userId/follow", async (req) => {
  const id = intParam(req.params.userId, "user_id");
  if (id === req.user.id) throw badRequest("Cannot follow yourself");
  // Only people of your own institution
  const target = await findById("users", id);
  if (!target) throw notFound("User not found");
  if (!isPlatformOwner(req.user) && target.institution_id !== req.user.institution_id) throw forbidden("Access denied");
  const existing = await findOne("user_follows", { follower_id: req.user.id, followed_id: id });
  if (existing) await remove("user_follows", { id: existing.id });
  else await insert("user_follows", { follower_id: req.user.id, followed_id: id });
  return { followed: !existing };
});

router.delete("/posts/:postId", async (req, res) => {
  const post = await visiblePost(req, intParam(req.params.postId, "post_id"));
  if (post.author_id !== req.user.id && !isAdminOrHigher(req.user) && !isPlatformOwner(req.user)) {
    throw forbidden("Not authorized to delete this post");
  }
  await transaction(async (trx) => {
    await trx("post_likes").where("post_id", post.id).del();
    await trx("comments").where("post_id", post.id).del();
    await trx("posts").where("id", post.id).del();
  });
  res.status(204).end();
});

export default router;
