/** /announcements — per-institution announcements; the platform owner sees all of them. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, hydrateAll, insert, updateById, remove } from "../db/index.js";
import { forbidden, notFound } from "../lib/errors.js";
import { intParam, paging, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";

const router = createRouter();
router.use(requireUser);

const AUTHOR_ROLES = ["admin", "super_admin", "platform_owner", "teacher", "school_teacher", "school_owner", "school_principal", "institution_admin"];
const isOwner = (u) => u.role === "platform_owner" || Boolean(u.is_platform_admin);

function serialize(a) {
  const author = a.author_first_name != null ? `${a.author_first_name} ${a.author_last_name}` : null;
  return {
    id: a.id,
    title: a.title || "",
    content: a.content || "",
    target_audience: a.target_audience,
    target_roles: a.target_audience, // alias the frontend reads
    is_active: true,
    created_at: a.created_at || new Date().toISOString(),
    expires_at: null,
    author_id: a.author_id,
    author_name: author,
    institution_id: a.institution_id,
  };
}

const withAuthor = () =>
  db("announcements as a")
    .leftJoin("users as u", "u.id", "a.author_id")
    .select("a.*", "u.first_name as author_first_name", "u.last_name as author_last_name");

async function load(id) {
  const row = await withAuthor().where("a.id", id).first();
  if (!row) throw notFound("Not found");
  return hydrateAll("announcements", [row])[0];
}

function requireAuthor(user) {
  if (!AUTHOR_ROLES.includes(user.role)) throw forbidden("Admins only");
}

function requireSameInstitution(user, a, action) {
  if (isOwner(user)) return;
  if (a.institution_id !== user.institution_id) throw forbidden(`Cannot ${action} another institution's announcement`);
}

router.get("/", async (req) => {
  const { skip, limit } = paging(req.query, { limit: 50, max: 200 });
  let q = withAuthor().orderBy("a.created_at", "desc");
  if (!isOwner(req.user)) {
    // Platform-wide announcements (institution_id null) reach every institution
    const instId = req.user.institution_id;
    q = instId ? q.where((b) => b.where("a.institution_id", instId).orWhereNull("a.institution_id")) : q.whereNull("a.institution_id");
  }
  return hydrateAll("announcements", await q.offset(skip).limit(limit)).map(serialize);
});

router.post("/", async (req, res) => {
  requireAuthor(req.user);
  const d = validateBody(req.body, { title: "string", content: "string", target_audience: "string?" });
  const a = await insert("announcements", {
    title: d.title,
    content: d.content,
    target_audience: d.target_audience || "all",
    author_id: req.user.id,
    institution_id: req.user.institution_id,
  });
  return status(res, 201, serialize({ ...a, author_first_name: req.user.first_name, author_last_name: req.user.last_name }));
});

router.get("/:announcementId", async (req) => {
  const a = await load(intParam(req.params.announcementId, "announcement_id"));
  if (!isOwner(req.user) && a.institution_id && a.institution_id !== req.user.institution_id) throw forbidden("Access denied");
  return serialize(a);
});

router.put("/:announcementId", async (req) => {
  requireAuthor(req.user);
  const a = await load(intParam(req.params.announcementId, "announcement_id"));
  requireSameInstitution(req.user, a, "edit");
  const patch = {};
  for (const k of ["title", "content", "target_audience"]) if (req.body?.[k] !== undefined) patch[k] = req.body[k];
  await updateById("announcements", a.id, patch);
  return serialize(await load(a.id));
});

router.delete("/:announcementId", async (req, res) => {
  requireAuthor(req.user);
  const a = await findById("announcements", intParam(req.params.announcementId, "announcement_id"));
  if (!a) throw notFound("Not found");
  requireSameInstitution(req.user, a, "delete");
  await remove("announcements", { id: a.id });
  res.status(204).end();
});

export default router;
