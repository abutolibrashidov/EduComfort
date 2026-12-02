// Create missing tables/columns and the platform owner, then exit: npm run db:init
import { db } from "../src/db/index.js";
import { ensureSchema } from "../src/db/schema.js";
import { seedPlatformOwner } from "../src/services/seed.js";
import { ensureAccessCodes } from "../src/services/accessCode.js";
import { logger } from "../src/lib/logger.js";

try {
  await ensureSchema();
  await seedPlatformOwner();
  const issued = await ensureAccessCodes();
  logger.info(`Database ready${issued ? ` (${issued} access codes issued)` : ""}`);
} catch (err) {
  logger.error("Database init failed:", err);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
