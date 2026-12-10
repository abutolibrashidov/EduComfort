/** /api/learners — public learner sign-up and browsing of institutions, courses and groups. */
import { createRouter, status } from "../lib/router.js";
import { db, findOne, hydrateAll, insert, where, ilike } from "../db/index.js";
import { badRequest, notFound } from "../lib/errors.js";
import { intParam, optInt, paging, validateBody } from "../lib/params.js";
import { pick, pickAll } from "../lib/serialize.js";
import { perMinute } from "../middleware/rateLimit.js";
import { hashPassword } from "../lib/security.js";
import { normalizePhone, generateStudentToken } from "../services/users.js";
import { generateAccessCode } from "../services/accessCode.js";
import { assertSelfRegistrationOpen } from "../services/platformSettings.js";

const router = createRouter();

const INSTITUTION_FIELDS = ["id", "name", "subdomain", "description", "logo_url", "primary_color", "secondary_color"];
const COURSE_FIELDS = ["id", "name", "description", "course_code", "level", "category", "institution_id", "institution_name"];
const GROUP_FIELDS = ["id", "name", "level", "max_students", "current_students", "institution_id"];

router.post("/register", perMinute(5), async (req, res) => {
  await assertSelfRegistrationOpen();
  const data = validateBody(req.body, {
    first_name: "string",
    last_name: "string",
    phone_number: "string",
    email: "string?",
    password: "string",
  });
  const phone = normalizePhone(data.phone_number);
  const email = data.email?.trim() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest("Invalid email address");
  if (data.password.length < 6) throw badRequest("Password must be at least 6 characters");

  if (await db("users").where("phone_number", phone).first("id")) throw badRequest("Phone number already registered");
  if (email && (await db("users").whereRaw("lower(email) = ?", [email.toLowerCase()]).first("id"))) {
    throw badRequest("Email already registered");
  }

  // Learners are not tied to one institution; an institution links them later
  const learner = await insert("users", {
    first_name: data.first_name.trim(),
    last_name: data.last_name.trim(),
    phone_number: phone,
    email,
    password_hash: hashPassword(data.password),
    role: "student",
    user_type: "individual",
    institution_id: null,
    is_active: true,
    student_token: await generateStudentToken(),
    access_code: await generateAccessCode(),
  });

  return status(res, 201, {
    message: "Learner registered successfully",
    user_id: learner.id,
    phone_number: learner.phone_number,
    email: learner.email,
  });
});

async function activeInstitution(id) {
  const inst = await findOne("institutions", { id, is_active: true });
  if (!inst) throw notFound("Institution not found or inactive");
  return inst;
}

router.get("/institutions", async (req) => {
  const { skip, limit } = paging(req.query);
  let q = db("institutions").where(where("institutions", { is_active: true }));
  if (req.query.search) q = q.whereRaw(...ilike("name", req.query.search));
  return pickAll(hydrateAll("institutions", await q.offset(skip).limit(limit)), INSTITUTION_FIELDS);
});

router.get("/institutions/:institutionId/courses", async (req) => {
  const inst = await activeInstitution(intParam(req.params.institutionId, "institution_id"));
  const { skip, limit } = paging(req.query);
  let q = db("courses").where(where("courses", { institution_id: inst.id, is_active: true }));
  if (req.query.category) q = q.where("category", req.query.category);
  if (req.query.level) q = q.where("level", req.query.level);
  const rows = hydrateAll("courses", await q.offset(skip).limit(limit));
  return rows.map((c) => pick({ ...c, institution_name: inst.name }, COURSE_FIELDS));
});

router.get("/courses", async (req) => {
  const { skip, limit } = paging(req.query);
  let q = db("courses as c")
    .join("institutions as i", "i.id", "c.institution_id")
    .where("c.is_active", where("courses", { is_active: true }).is_active)
    .where("i.is_active", where("institutions", { is_active: true }).is_active)
    .select("c.*", "i.name as institution_name");
  if (req.query.category) q = q.where("c.category", req.query.category);
  if (req.query.level) q = q.where("c.level", req.query.level);
  const institutionId = optInt(req.query.institution_id);
  if (institutionId) q = q.where("c.institution_id", institutionId);
  return pickAll(hydrateAll("courses", await q.offset(skip).limit(limit)), COURSE_FIELDS);
});

router.get("/institutions/:institutionId/groups", async (req) => {
  const inst = await activeInstitution(intParam(req.params.institutionId, "institution_id"));
  const { skip, limit } = paging(req.query);
  const rows = await db("groups")
    .where(where("groups", { institution_id: inst.id, is_active: true }))
    .whereRaw("coalesce(current_students, 0) < coalesce(max_students, 0)")
    .offset(skip)
    .limit(limit);
  return pickAll(hydrateAll("groups", rows), GROUP_FIELDS);
});

router.get("/institutions/:institutionId", async (req) => {
  return pick(await activeInstitution(intParam(req.params.institutionId, "institution_id")), INSTITUTION_FIELDS);
});

export default router;
