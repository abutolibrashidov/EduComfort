/** /institutions — the signed-in user's institution: settings, branding, logo. */
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, update, updateById } from "../db/index.js";
import { HttpError, badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";
import { isAdminOrHigher, isSuperAdmin } from "../lib/permissions.js";
import { saveUpload, deleteStored, uploader, extOf } from "../lib/storage.js";

const router = createRouter();
router.use(requireUser);

const ALLOWED_LOGO_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"]; // no .svg: it can carry scripts
const MAX_LOGO_SIZE_BYTES = 5 * 1024 * 1024;

const FIELDS = [
  "id", "name", "subdomain", "institution_type", "contact_email", "contact_phone", "address",
  "description", "logo_url", "brand_name", "primary_color", "secondary_color", "slogan",
  "subscription_tier", "is_active", "subscription", "payment_card_number", "payment_card_holder", "shop_enabled",
];
const EDITABLE = [
  "name", "contact_email", "contact_phone", "address", "description",
  "brand_name", "primary_color", "secondary_color", "slogan", "payment_card_number", "payment_card_holder",
];

async function serialize(inst) {
  const sub = await findOne("institution_subscriptions", { institution_id: inst.id });
  return pick(
    {
      ...inst,
      subscription: sub
        ? pick(sub, ["plan", "status", "start_date", "next_billing_date", "auto_renew"])
        : null,
    },
    FIELDS
  );
}

/** The current user's institution, with strict tenant isolation. */
export async function userInstitution(user) {
  if (!user.institution_id) {
    if (user.is_platform_admin || user.role === "platform_owner") {
      throw forbidden("Platform staff must specify an institution context");
    }
    throw notFound("User is not associated with any institution");
  }
  const inst = await findById("institutions", user.institution_id);
  if (!inst) throw notFound("Institution not found");
  return inst;
}

function validateUpdate(body) {
  const data = {};
  const errors = [];
  for (const key of EDITABLE) {
    if (body?.[key] === undefined) continue;
    const v = body[key];
    if (v !== null && typeof v !== "string") errors.push([key, "Input should be a valid string", "string_type"]);
    else if (key === "name" && (!v || v.length > 200)) errors.push([key, "String should have 1-200 characters", "string_too_short"]);
    else if ((key === "primary_color" || key === "secondary_color") && v !== null && !/^#[0-9A-Fa-f]{6}$/.test(v)) {
      errors.push([key, "String should match pattern '^#[0-9A-Fa-f]{6}$'", "string_pattern_mismatch"]);
    } else if (key === "payment_card_number") {
      // Card parents pay to from the Telegram bot: stored as digits only
      const digits = String(v ?? "").replace(/[\s-]/g, "");
      if (digits && !/^\d{16,19}$/.test(digits)) errors.push([key, "Karta raqami 16 ta raqamdan iborat bo'lishi kerak", "string_pattern_mismatch"]);
      else data[key] = digits || null;
    } else if (key === "payment_card_holder") {
      const holder = String(v ?? "").trim();
      if (holder.length > 120) errors.push([key, "String should have at most 120 characters", "string_too_long"]);
      else data[key] = holder || null;
    } else data[key] = v;
  }
  if (errors.length) throw validationError(errors);
  return data;
}

router.get("/current", async (req) => {
  const u = req.user;
  if (u.role === "platform_owner") {
    return {
      id: 0,
      name: "Platform Administration",
      subdomain: "platform",
      institution_type: "platform",
      contact_email: u.email,
      contact_phone: null,
      address: null,
      description: "Platform Owner Management Interface",
      brand_name: "EduComfort Platform",
      logo_url: null,
      primary_color: "#001529",
      secondary_color: "#1890ff",
      slogan: null,
      subscription_tier: "enterprise",
      is_active: true,
      subscription: { plan: "gold", status: "active", start_date: new Date().toISOString(), auto_renew: true, next_billing_date: null },
    };
  }
  return serialize(await userInstitution(u));
});

router.put("/current", async (req) => {
  if (!isAdminOrHigher(req.user)) throw forbidden("Only admins can update institution settings");
  // The card parents pay to is the owner's decision, not every admin's
  const cardChange = ["payment_card_number", "payment_card_holder"].some((k) => req.body?.[k] !== undefined);
  if (cardChange && !isSuperAdmin(req.user)) throw forbidden("Karta raqamini faqat markaz egasi o'zgartira oladi");
  const inst = await userInstitution(req.user);
  const updated = await updateById("institutions", inst.id, validateUpdate(req.body));
  return serialize(updated);
});

router.post("/current/logo", uploader({ maxMb: 10 }).single("file"), async (req) => {
  if (!isAdminOrHigher(req.user)) throw forbidden("Only admins can upload institution logos");
  const file = req.file;
  if (!file) throw validationError([["file", "Field required", "missing"]]);
  const ext = extOf(file.originalname);
  if (!ALLOWED_LOGO_EXTENSIONS.includes(ext)) {
    throw badRequest(`Invalid file type '${ext}'. Allowed: ${[...ALLOWED_LOGO_EXTENSIONS].sort().join(", ")}`);
  }
  if (file.size > MAX_LOGO_SIZE_BYTES) throw new HttpError(413, "File too large. Maximum size is 5 MB");

  const inst = await userInstitution(req.user);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "_").slice(0, 15);
  const logoUrl = await saveUpload(file, "logos", { filename: `institution_${inst.id}_${stamp}${ext}` });
  if (inst.logo_url) await deleteStored(inst.logo_url);
  return serialize(await updateById("institutions", inst.id, { logo_url: logoUrl }));
});

router.get("", async (req) => {
  if (req.user.role !== "platform_owner") throw forbidden("Only the platform owner can list all institutions");
  const rows = await db("institutions").whereNot("subdomain", "educomfort").orderBy("id");
  const out = [];
  for (const r of rows) out.push(await serialize(await findById("institutions", r.id)));
  return out;
});

/** Link an existing individual learner (by email) to the current institution. */
router.post("/learners/link", async (req) => {
  if (!["admin", "super_admin"].includes(req.user.role)) throw forbidden("Only admins can link learners");
  const email = req.body?.email;
  if (!email || typeof email !== "string") throw validationError([["email", "Field required", "missing"]]);
  const inst = await userInstitution(req.user);

  const learner = await db("users").whereRaw("lower(email) = ?", [email.trim().toLowerCase()]).first();
  if (!learner) throw notFound("No user found with that email");
  if (learner.role !== "student") throw badRequest("The specified user is not a student");
  if (learner.institution_id != null) {
    throw badRequest(learner.institution_id === inst.id ? "User is already in your institution" : "User belongs to another institution");
  }
  await update("users", { id: learner.id }, { institution_id: inst.id });
  return { message: `Learner '${email}' successfully linked to '${inst.name}'` };
});

router.get("/:institutionId", async (req) => {
  const id = intParam(req.params.institutionId, "institution_id");
  const role = req.user.role;
  if (!["super_admin", "platform_owner"].includes(role)) throw forbidden("Insufficient permissions");
  if (role === "super_admin" && id !== req.user.institution_id) {
    throw forbidden("Super admins can only view their own institution");
  }
  const inst = await findById("institutions", id);
  if (!inst) throw notFound("Institution not found");
  return serialize(inst);
});

export default router;
