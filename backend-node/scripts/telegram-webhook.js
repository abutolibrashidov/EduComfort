// Point the Telegram bot at this server by hand: npm run telegram:webhook -- https://api.educomfort.uz
// (On Railway the server does this itself on start; this is for other hosts or to check the setup.)
import { settings } from "../src/config.js";
import { ALLOWED_UPDATES, tg, webhookSecret } from "../src/services/telegramBot.js";

const base = (process.argv[2] || settings.TELEGRAM_WEBHOOK_URL || "").replace(/\/+$/, "");
if (!base.startsWith("https://")) {
  console.error("Usage: npm run telegram:webhook -- https://your-api-domain");
  process.exit(1);
}
if (!settings.TELEGRAM_BOT_TOKEN || !webhookSecret()) {
  console.error("Set TELEGRAM_BOT_TOKEN (and SECRET_KEY or TELEGRAM_WEBHOOK_SECRET) in .env first.");
  process.exit(1);
}
const ok = await tg("setWebhook", { url: `${base}/telegram/webhook`, secret_token: webhookSecret(), allowed_updates: ALLOWED_UPDATES });
console.log(ok ? `Webhook set: ${base}/telegram/webhook` : "setWebhook failed (see the log above)");
console.log(await tg("getWebhookInfo"));
process.exit(ok ? 0 : 1);
