import { db, columns, findOne, insert, update } from "../db/index.js";
import { logger } from "../lib/logger.js";
import { cascadeDeleteUser } from "./users.js";

// Every table with an institution_id column, from the exported schema
const INSTITUTION_TABLES = Object.entries(columns)
  .filter(([name, cols]) => cols.institution_id && name !== "users" && name !== "institutions")
  .map(([name]) => name);

/**
 * Permanently delete an institution: its users (with their data), then every row
 * tied to it. Foreign keys between those tables are resolved by repeating passes
 * until nothing more can be deleted.
 */
export async function cascadeDeleteInstitution(institutionId) {
  const users = await db("users").where("institution_id", institutionId).select("id");
  logger.info(`Deleting institution ${institutionId}: ${users.length} users`);
  for (const u of users) {
    try {
      await cascadeDeleteUser(u.id);
    } catch (err) {
      logger.error(`Failed to scrub user ${u.id} during institution delete: ${err.message}`);
    }
  }

  let remaining = [...INSTITUTION_TABLES];
  for (let pass = 0; pass < 6 && remaining.length; pass++) {
    const failed = [];
    for (const table of remaining) {
      try {
        await db(table).where("institution_id", institutionId).del();
      } catch {
        failed.push(table);
      }
    }
    if (failed.length === remaining.length) break;
    remaining = failed;
  }
  try {
    await db("platform_notifications").where("related_institution_id", institutionId).update({ related_institution_id: null });
  } catch {
    // older databases without the table
  }
  await db("institutions").where("id", institutionId).del();
  logger.info(`Institution ${institutionId} fully removed${remaining.length ? ` (left rows in: ${remaining.join(", ")})` : ""}`);
}

// ───────────────────────── Platform plan settings ─────────────────────────

export const DEFAULT_PRICES = {
  plan_price_small: 300000,
  plan_price_medium: 500000,
  plan_price_large: 800000,
  plan_price_enterprise: 1000000,
};
export const DEFAULT_LIMITS = {
  plan_limit_small: 100,
  plan_limit_medium: 300,
  plan_limit_large: 600,
  plan_limit_enterprise: 1000,
};

export async function seedDefaultPrices() {
  for (const [key, value] of Object.entries({ ...DEFAULT_PRICES, ...DEFAULT_LIMITS })) {
    if (!(await findOne("platform_settings", { key }))) {
      const kind = key.startsWith("plan_price") ? "Monthly price" : "Student limit";
      await insert("platform_settings", { key, value, description: `${kind} for ${key.split("_").pop()} plan` });
    }
  }
}

export async function getPlanSettings() {
  const keys = [...Object.keys(DEFAULT_PRICES), ...Object.keys(DEFAULT_LIMITS)];
  const rows = await db("platform_settings").whereIn("key", keys);
  const lookup = {};
  for (const r of rows) {
    let v = r.value;
    if (typeof v === "string") {
      try {
        v = JSON.parse(v);
      } catch {
        // plain string
      }
    }
    lookup[r.key] = v;
  }
  const num = (k, d) => Number(lookup[k] ?? d);
  return {
    small_price: num("plan_price_small", DEFAULT_PRICES.plan_price_small),
    medium_price: num("plan_price_medium", DEFAULT_PRICES.plan_price_medium),
    large_price: num("plan_price_large", DEFAULT_PRICES.plan_price_large),
    enterprise_price: num("plan_price_enterprise", DEFAULT_PRICES.plan_price_enterprise),
    small_limit: Math.trunc(num("plan_limit_small", DEFAULT_LIMITS.plan_limit_small)),
    medium_limit: Math.trunc(num("plan_limit_medium", DEFAULT_LIMITS.plan_limit_medium)),
    large_limit: Math.trunc(num("plan_limit_large", DEFAULT_LIMITS.plan_limit_large)),
    enterprise_limit: Math.trunc(num("plan_limit_enterprise", DEFAULT_LIMITS.plan_limit_enterprise)),
  };
}

export async function setPlatformSetting(key, value) {
  const row = await findOne("platform_settings", { key });
  if (row) await update("platform_settings", { id: row.id }, { value });
  else await insert("platform_settings", { key, value });
}
