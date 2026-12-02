import { settings } from "./config.js";
import { createApp } from "./app.js";
import { db } from "./db/index.js";
import { ensureSchema } from "./db/schema.js";
import { logger } from "./lib/logger.js";
import { seedPlatformOwner } from "./services/seed.js";
import { ensureAccessCodes } from "./services/accessCode.js";
import { startJobs } from "./jobs/index.js";

async function main() {
  logger.info("Starting backend initialization...");
  await ensureSchema();

  try {
    await seedPlatformOwner();
  } catch (err) {
    logger.warn(`Super admin seeding skipped: ${err.message}`);
  }
  try {
    const issued = await ensureAccessCodes();
    if (issued) logger.info(`Issued access codes to ${issued} students/teachers`);
  } catch (err) {
    logger.warn(`Access code backfill skipped: ${err.message}`);
  }

  const app = createApp();
  const server = app.listen(settings.PORT, () => {
    logger.info(`EduComfort API listening on http://localhost:${settings.PORT} [${settings.ENVIRONMENT}]`);
  });
  if (process.env.DISABLE_JOBS !== "1") startJobs();

  const shutdown = async () => {
    logger.info("Shutting down backend...");
    server.close();
    await db.destroy();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  logger.error("Startup failed:", err);
  process.exit(1);
});
