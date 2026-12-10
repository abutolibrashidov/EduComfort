/** Platform-wide switches the owner sets on /platform/settings (stored in platform_settings). */
import { db, hydrateAll } from "../db/index.js";
import { HttpError, forbidden } from "../lib/errors.js";

export const GENERAL_DEFAULTS = {
  platform_name: "EduComfort",
  support_email: "support@educomfort.uz",
  default_language: "uz",
  max_institutions: 100,
  maintenance_mode: false,
  allow_self_registration: true,
};

const keyOf = (name) => `general_${name}`;

export async function getGeneralSettings() {
  const rows = await db("platform_settings").whereIn("key", Object.keys(GENERAL_DEFAULTS).map(keyOf));
  const out = { ...GENERAL_DEFAULTS };
  for (const r of hydrateAll("platform_settings", rows)) out[r.key.slice("general_".length)] = r.value;
  return out;
}

export { keyOf as generalSettingKey };

/** Maintenance mode: only the platform owner can sign in. */
export async function assertSignInAllowed(user) {
  if (user.role === "platform_owner" || user.is_platform_admin) return;
  if ((await getGeneralSettings()).maintenance_mode) {
    throw new HttpError(503, "Platform is under maintenance. Please try again later.");
  }
}

export async function assertSelfRegistrationOpen() {
  if (!(await getGeneralSettings()).allow_self_registration) throw forbidden("Self-registration is currently disabled");
}

/** Cap on institutions, counted without deleted ones. */
export async function assertInstitutionCapacity() {
  const { max_institutions: max } = await getGeneralSettings();
  if (!(Number(max) > 0)) return;
  const row = await db("institutions").whereNot("subdomain", "like", "%__deleted_%").count({ c: "*" }).first();
  if (Number(row?.c || 0) >= Number(max)) throw forbidden("The platform has reached its institution limit");
}
