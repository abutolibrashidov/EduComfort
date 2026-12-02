import { db, insert } from "../db/index.js";
import { settings } from "../config.js";
import { hashPassword } from "../lib/security.js";
import { logger } from "../lib/logger.js";

/**
 * Create the platform owner from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PHONE / SUPER_ADMIN_PASSWORD
 * if it does not exist yet. Safe to run on every start.
 */
export async function seedPlatformOwner() {
  if (!(settings.SUPER_ADMIN_EMAIL && settings.SUPER_ADMIN_PASSWORD)) {
    logger.info("SUPER_ADMIN_EMAIL/SUPER_ADMIN_PASSWORD not set — skipping Super Admin seeding");
    return;
  }
  const existing = await db("users").whereRaw("lower(email) = ?", [settings.SUPER_ADMIN_EMAIL.toLowerCase()]).first("id");
  if (existing) return;

  await insert("users", {
    email: settings.SUPER_ADMIN_EMAIL,
    phone_number: settings.SUPER_ADMIN_PHONE || settings.SUPER_ADMIN_EMAIL,
    first_name: "Platform",
    last_name: "Owner",
    role: "platform_owner",
    user_type: "platform",
    institution_id: null,
    is_super_admin: true,
    is_platform_admin: true,
    is_active: true,
    password_hash: hashPassword(settings.SUPER_ADMIN_PASSWORD),
  });
  logger.info(`Super Admin created: ${settings.SUPER_ADMIN_EMAIL}`);
}
