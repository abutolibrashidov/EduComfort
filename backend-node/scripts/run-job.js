// Run a scheduled job once, now: npm run job -- student-billing
import { db } from "../src/db/index.js";
import { runJob } from "../src/jobs/index.js";
import { logger } from "../src/lib/logger.js";

const name = process.argv[2];
try {
  await runJob(name);
  logger.info(`Job ${name} finished`);
} catch (err) {
  logger.error(err.message);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
