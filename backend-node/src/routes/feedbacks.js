/** /feedbacks — product feedback from any user, reviewed by the platform owner. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, hydrateAll, insert, remove } from "../db/index.js";
import { forbidden, notFound } from "../lib/errors.js";
import { intParam, paging, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { fullName } from "../lib/serialize.js";

const router = createRouter();
router.use(requireUser);

function platformStaff(user) {
  if (!(user.is_platform_admin || user.role === "platform_owner")) throw forbidden("Access denied");
}

const serialize = (f, author) => ({
  id: f.id,
  user_id: f.user_id,
  user_name: (author && fullName(author)) || "Unknown",
  user_role: author?.role || "unknown",
  content: f.content,
  type: f.type || "general",
  created_at: f.created_at,
});

router.post("/", async (req, res) => {
  const d = validateBody(req.body, { content: "string", type: "string?" });
  const f = await insert("feedbacks", { content: d.content, type: d.type || "general", user_id: req.user.id });
  return status(res, 201, serialize(f, req.user));
});

router.get("/", async (req) => {
  platformStaff(req.user);
  const { skip, limit } = paging(req.query, { limit: 100, max: 500 });
  const rows = await db("feedbacks as f")
    .leftJoin("users as u", "u.id", "f.user_id")
    .orderBy("f.created_at", "desc")
    .offset(skip)
    .limit(limit)
    .select("f.*", "u.first_name", "u.last_name", "u.role as author_role");
  return hydrateAll("feedbacks", rows).map((f) =>
    serialize(f, f.first_name != null ? { first_name: f.first_name, last_name: f.last_name, role: f.author_role } : null)
  );
});

router.delete("/:feedbackId", async (req) => {
  platformStaff(req.user);
  const f = await findById("feedbacks", intParam(req.params.feedbackId, "feedback_id"));
  if (!f) throw notFound("Feedback not found");
  await remove("feedbacks", { id: f.id });
  return { message: "Feedback deleted", id: f.id };
});

export default router;
