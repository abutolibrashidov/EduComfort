import { db, insert, updateById } from "../db/index.js";
import { settings } from "../config.js";
import { hashPassword, verifyPassword } from "../lib/security.js";
import { logger } from "../lib/logger.js";
import { normalizePhone, whereLogin } from "./users.js";

/**
 * Create the platform owner from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PHONE / SUPER_ADMIN_PASSWORD,
 * or bring an existing one in line with them (phone, password, owner flags).
 * The env vars are the source of truth, so changing them on Railway and redeploying is enough.
 * Safe to run on every start.
 */
export async function seedPlatformOwner() {
  if (!(settings.SUPER_ADMIN_EMAIL && settings.SUPER_ADMIN_PASSWORD)) {
    logger.info("SUPER_ADMIN_EMAIL/SUPER_ADMIN_PASSWORD not set — skipping Super Admin seeding");
    return;
  }
  const email = settings.SUPER_ADMIN_EMAIL.trim();
  const phone = settings.SUPER_ADMIN_PHONE ? normalizePhone(settings.SUPER_ADMIN_PHONE) : null;
  const ownerFlags = {
    role: "platform_owner",
    user_type: "platform",
    institution_id: null,
    is_super_admin: true,
    is_platform_admin: true,
    is_active: true,
  };

  const existing = await db("users").whereRaw("lower(email) = ?", [email.toLowerCase()]).first();
  if (!existing) {
    await insert("users", {
      email,
      phone_number: phone || email,
      first_name: "Platform",
      last_name: "Owner",
      ...ownerFlags,
      password_hash: hashPassword(settings.SUPER_ADMIN_PASSWORD),
    });
    logger.info(`Super Admin created: ${email}`);
    return;
  }

  const changes = {};
  for (const [key, value] of Object.entries(ownerFlags)) {
    // SQLite stores booleans as 0/1
    if (existing[key] !== value && !(typeof value === "boolean" && Boolean(existing[key]) === value)) changes[key] = value;
  }
  if (!verifyPassword(settings.SUPER_ADMIN_PASSWORD, existing.password_hash)) {
    changes.password_hash = hashPassword(settings.SUPER_ADMIN_PASSWORD);
  }
  if (phone && existing.phone_number !== phone) {
    // Login by phone picks the first match, so the number must belong to the owner alone
    const taken = await whereLogin(db("users"), phone).whereNot("id", existing.id).first("id");
    if (taken) logger.warn(`SUPER_ADMIN_PHONE ${phone} is already used by user_id=${taken.id}; owner phone left as is`);
    else changes.phone_number = phone;
  }
  if (Object.keys(changes).length === 0) return;

  await updateById("users", existing.id, changes);
  const fields = Object.keys(changes).map((k) => (k === "password_hash" ? "password" : k));
  logger.info(`Super Admin ${email} synced from env: ${fields.join(", ")}`);
}
