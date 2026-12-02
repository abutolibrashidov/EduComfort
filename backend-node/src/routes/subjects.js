/** /subjects — subjects taught by an institution. */
import { createRouter, status } from "../lib/router.js";
import { db, findOne, hydrateAll, insert, updateById, remove, ilike } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, optInt, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";
import { isAdminOrHigher, isPlatformOwner } from "../lib/permissions.js";

const router = createRouter();
router.use(requireUser);

const FIELDS = ["id", "name", "name_uz", "name_ru", "code", "color", "description", "institution_id"];
const EDITABLE = ["name", "name_uz", "name_ru", "code", "color", "description"];

router.post("/", async (req, res) => {
  const u = req.user;
  if (!isAdminOrHigher(u)) throw forbidden("Only admin can create subjects");
  if (!u.institution_id && !u.is_platform_admin && !u.is_super_admin) {
    throw forbidden("You must belong to an institution to create subjects");
  }
  const d = validateBody(req.body, { name: "string", name_uz: "string?", name_ru: "string?", code: "string?", color: "string?", description: "string?" });
  let q = db("subjects").where("name", d.name.trim());
  if (!u.is_platform_admin && u.institution_id) q = q.where("institution_id", u.institution_id);
  if (await q.first("id")) throw badRequest("Subject already exists in this institution");

  const subject = await insert("subjects", {
    name: d.name.trim(),
    name_uz: d.name_uz ?? null,
    name_ru: d.name_ru ?? null,
    code: d.code ?? null,
    color: d.color ?? "#1890ff",
    description: d.description ?? null,
    institution_id: u.institution_id,
  });
  return status(res, 201, pick(subject, FIELDS));
});

router.get("/", async (req) => {
  let q = db("subjects").orderBy("id");
  const id = optInt(req.query.subject_id);
  if (id) q = q.where("id", id);
  if (req.query.name) q = q.whereRaw(...ilike("name", req.query.name));
  if (!req.user.is_platform_admin) q = q.where("institution_id", req.user.institution_id ?? -1);
  return hydrateAll("subjects", await q).map((s) => pick(s, FIELDS));
});

router.get("/:subjectId", async (req) => {
  const cond = { id: intParam(req.params.subjectId, "subject_id") };
  if (!isPlatformOwner(req.user) && req.user.institution_id) cond.institution_id = req.user.institution_id;
  const s = await findOne("subjects", cond);
  if (!s) throw notFound("Subject not found");
  return pick(s, FIELDS);
});

async function ownSubject(req) {
  const cond = { id: intParam(req.params.subjectId, "subject_id") };
  if (!req.user.is_platform_admin) {
    if (!req.user.institution_id) throw forbidden("Access denied");
    cond.institution_id = req.user.institution_id;
  }
  const s = await findOne("subjects", cond);
  if (!s) throw notFound("Subject not found or access denied");
  return s;
}

router.put("/:subjectId", async (req) => {
  if (!isAdminOrHigher(req.user)) throw forbidden("Only admin can update subjects");
  const s = await ownSubject(req);
  const patch = {};
  for (const k of EDITABLE) if (req.body?.[k] !== undefined) patch[k] = req.body[k];
  return pick(await updateById("subjects", s.id, patch), FIELDS);
});

router.delete("/:subjectId", async (req, res) => {
  if (!isAdminOrHigher(req.user)) throw forbidden("Only admin can delete subjects");
  const s = await ownSubject(req);
  await db("groups").where("subject_id", s.id).update({ subject_id: null });
  await remove("subjects", { id: s.id });
  res.status(204).end();
});

export default router;
