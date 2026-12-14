import { settings } from "./config.js";
import { createApp } from "./app.js";
import { db } from "./db/index.js";
import { ensureSchema } from "./db/schema.js";
import { logger } from "./lib/logger.js";
import { seedPlatformOwner } from "./services/seed.js";
import { ensureAccessCodes } from "./services/accessCode.js";
import { startJobs } from "./jobs/index.js";
import { startBot, stopPolling } from "./services/telegramBot.js";
import { processTelegramUpdate } from "./routes/telegram.js";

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
    // Point the Telegram bot at this server (needs only TELEGRAM_BOT_TOKEN on Railway);
    // on your own computer, where Telegram can't reach the server, ask Telegram for updates instead.
    // The log says plainly whether the bot is on, and if not, why.
    startBot(processTelegramUpdate).catch((err) => logger.error(`Telegram bot did not start: ${err.message}`));
  });
  if (process.env.DISABLE_JOBS !== "1") startJobs();

  const shutdown = async () => {
    logger.info("Shutting down backend...");
    stopPolling();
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
