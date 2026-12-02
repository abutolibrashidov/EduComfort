// Point the Telegram bot at this server: npm run telegram:webhook -- https://api.educomfort.uz
import { settings } from "../src/config.js";

const base = (process.argv[2] || "").replace(/\/+$/, "");
if (!base.startsWith("https://")) {
  console.error("Usage: npm run telegram:webhook -- https://your-api-domain");
  process.exit(1);
}
if (!settings.TELEGRAM_BOT_TOKEN || !settings.TELEGRAM_WEBHOOK_SECRET) {
  console.error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in .env first.");
  process.exit(1);
}
const res = await fetch(`https://api.telegram.org/bot${settings.TELEGRAM_BOT_TOKEN}/setWebhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url: `${base}/telegram/webhook`, secret_token: settings.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message"] }),
});
console.log(await res.json());
