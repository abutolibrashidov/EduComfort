import "dotenv/config";

const env = process.env;

function int(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

export const settings = {
  DATABASE_URL: env.DATABASE_URL || "sqlite:///./educomfort.db",
  DATABASE_READ_URL: env.DATABASE_READ_URL || null,

  SECRET_KEY: env.SECRET_KEY,
  ACCESS_TOKEN_EXPIRE_MINUTES: int(env.ACCESS_TOKEN_EXPIRE_MINUTES, 60),
  REFRESH_TOKEN_EXPIRE_DAYS: int(env.REFRESH_TOKEN_EXPIRE_DAYS, 30),
  ALGORITHM: env.ALGORITHM || "HS256",
  // Sign-up must prove the phone number with an SMS code (/auth/phone/*)
  REQUIRE_PHONE_VERIFICATION: env.REQUIRE_PHONE_VERIFICATION === "true" || env.REQUIRE_PHONE_VERIFICATION === "1",

  // Google Gemini: AI tutor, teacher assistant and question generator (/ai)
  GEMINI_API_KEY: env.GEMINI_API_KEY || null,
  GEMINI_MODEL: env.GEMINI_MODEL || "gemini-flash-latest",

  OPENAI_API_KEY: env.OPENAI_API_KEY || null,
  OPENAI_MODEL: env.OPENAI_MODEL || "gpt-3.5-turbo",

  CORS_ORIGINS: env.CORS_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173",

  AWS_ACCESS_KEY_ID: env.AWS_ACCESS_KEY_ID || null,
  AWS_SECRET_ACCESS_KEY: env.AWS_SECRET_ACCESS_KEY || null,
  AWS_S3_BUCKET_NAME: env.AWS_S3_BUCKET_NAME || null,
  AWS_S3_REGION: env.AWS_S3_REGION || "us-east-1",
  MEDIA_ROOT: env.MEDIA_ROOT || "uploads",

  ENVIRONMENT: env.ENVIRONMENT || "development",
  PORT: int(env.PORT, 8000),

  REDIS_URL: env.REDIS_URL || null,
  SENTRY_DSN: env.SENTRY_DSN || null,

  SMTP_HOST: env.SMTP_HOST || "smtp.gmail.com",
  SMTP_PORT: int(env.SMTP_PORT, 587),
  SMTP_USER: env.SMTP_USER || null,
  SMTP_PASSWORD: env.SMTP_PASSWORD || null,
  EMAIL_FROM: env.EMAIL_FROM || "EduComfort <noreply@educomfort.uz>",

  FRONTEND_URL: env.FRONTEND_URL || "https://educomfort.uz",

  ESKIZ_EMAIL: env.ESKIZ_EMAIL || null,
  ESKIZ_PASSWORD: env.ESKIZ_PASSWORD || null,

  CLICK_MERCHANT_ID: env.CLICK_MERCHANT_ID || null,
  CLICK_SERVICE_ID: env.CLICK_SERVICE_ID || null,
  CLICK_SECRET_KEY: env.CLICK_SECRET_KEY || null,

  UZUM_TERMINAL_ID: env.UZUM_TERMINAL_ID || null,
  UZUM_SECRET_KEY: env.UZUM_SECRET_KEY || null,

  TELEGRAM_BOT_TOKEN: env.TELEGRAM_BOT_TOKEN || null,
  TELEGRAM_WEBHOOK_SECRET: env.TELEGRAM_WEBHOOK_SECRET || null,
  TELEGRAM_BOT_USERNAME: env.TELEGRAM_BOT_USERNAME || null,
  // Public address of this API for the bot's webhook; on Railway it is found automatically
  TELEGRAM_WEBHOOK_URL: env.TELEGRAM_WEBHOOK_URL || (env.RAILWAY_PUBLIC_DOMAIN ? `https://${env.RAILWAY_PUBLIC_DOMAIN}` : null),
  // Bot admins (Telegram user ids, comma-separated); more can be added in the bot with /addadmin <id>
  TELEGRAM_ADMIN_IDS: env.TELEGRAM_ADMIN_IDS || "6148632963,6644238666",
  TELEGRAM_API_BASE: env.TELEGRAM_API_BASE || "https://api.telegram.org",
  // Without a public https address (your own computer) the server asks Telegram for updates itself.
  // auto: on when not in production and TELEGRAM_WEBHOOK_URL is empty; 0: off; force: take over a bot that has a webhook
  TELEGRAM_POLLING: String(env.TELEGRAM_POLLING || "auto").toLowerCase(),

  GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID || null,

  SUPER_ADMIN_EMAIL: env.SUPER_ADMIN_EMAIL || null,
  SUPER_ADMIN_PHONE: env.SUPER_ADMIN_PHONE || null,
  SUPER_ADMIN_PASSWORD: env.SUPER_ADMIN_PASSWORD || null,
};

export const isProduction = settings.ENVIRONMENT === "production";

if (!settings.SECRET_KEY) {
  throw new Error("SECRET_KEY is not set. Copy .env.example to .env and fill it in.");
}

// A container's SQLite file is wiped on every redeploy, taking all student data with it
if (isProduction && settings.DATABASE_URL.startsWith("sqlite") && env.ALLOW_SQLITE_IN_PRODUCTION !== "1") {
  throw new Error("DATABASE_URL must point to Postgres in production (set ALLOW_SQLITE_IN_PRODUCTION=1 only if the file sits on a persistent volume).");
}
