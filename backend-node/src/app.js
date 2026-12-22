import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import { settings, isProduction } from "./config.js";
import { db } from "./db/index.js";
import { HttpError } from "./lib/errors.js";
import { logger } from "./lib/logger.js";
import { mediaRoot, mountName, s3Configured } from "./lib/storage.js";
import routes from "./routes/index.js";

// ───────────────────────── CORS (same rules as the FastAPI app) ─────────────────────────
const origins = settings.CORS_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean);
if (!isProduction) {
  for (const o of ["http://localhost:5173", "http://127.0.0.1:5173"]) if (!origins.includes(o)) origins.push(o);
}
// Any localhost port is fine while developing, never in production
const devOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" }, contentSecurityPolicy: false }));
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || origins.includes(origin) || (!isProduction && devOrigin.test(origin))) return cb(null, true);
        cb(null, false);
      },
      credentials: true,
      exposedHeaders: ["Content-Disposition"],
    })
  );
  if (process.env.NODE_ENV !== "test") app.use(morgan(isProduction ? "combined" : "dev"));

  // Global per-IP limit (slowapi default_limits=["200/minute"]).
  // Not for the Telegram webhook: every parent's update comes from Telegram's few servers, so a busy
  // bot would hit the limit and parents' button presses would be dropped (the secret header guards it).
  // Nor for live game rooms: every player polls about once a second, and a whole class shares the
  // school's one IP (the routes need a signed-in user)
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 200,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      skip: (req) => process.env.NODE_ENV === "test" || req.path === "/telegram/webhook",
    })
  );

  // Telegram/Click/Uzum webhooks need the raw body for signature checks
  app.use(express.json({ limit: "25mb", verify: (req, _res, buf) => (req.rawBody = buf) }));
  app.use(express.urlencoded({ extended: true, limit: "25mb" }));

  // Uploaded files. With S3 the bucket serves them; otherwise this server does (e.g. a Railway volume at MEDIA_ROOT)
  // Uploaded files never run scripts, even an HTML or SVG that slipped through
  app.use(`/${mountName}`, (_req, res, next) => { res.setHeader("Content-Security-Policy", "script-src 'none'"); next(); });
  if (!isProduction || !s3Configured()) app.use(`/${mountName}`, express.static(mediaRoot, { fallthrough: false, dotfiles: "deny" }));

  app.get("/", (_req, res) =>
    res.json({ message: "EduComfort API", version: "2.0.0", runtime: "node", health: "/health" })
  );
  // Railway's healthcheck: a server that cannot reach its database is not healthy
  app.get("/health", async (_req, res) => {
    try {
      await db.raw("select 1");
      res.json({ status: "healthy", service: "EduComfort API", environment: settings.ENVIRONMENT, database: "ok" });
    } catch (err) {
      logger.error(`Health check: database unreachable (${err.message})`);
      res.status(503).json({ status: "unhealthy", service: "EduComfort API", environment: settings.ENVIRONMENT, database: "unreachable" });
    }
  });

  app.use(routes);

  // FastAPI-style 404
  app.use((_req, res) => res.status(404).json({ detail: "Not Found" }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err instanceof HttpError) {
      if (err.headers) res.set(err.headers);
      return res.status(err.status).json({ detail: err.detail });
    }
    if (err?.type === "entity.parse.failed") {
      return res.status(422).json({ detail: [{ loc: ["body"], msg: "JSON decode error", type: "json_invalid" }] });
    }
    if (err?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ detail: "File too large" });
    if (err?.name === "MulterError") return res.status(400).json({ detail: err.message });
    if (err?.status === 404 && err?.expose) return res.status(404).json({ detail: "Not Found" });

    const msg = String(err?.message || "");
    if (/FOREIGN KEY constraint failed|violates foreign key constraint/i.test(msg)) {
      return res.status(409).json({ detail: "This record is still used by other data and cannot be removed" });
    }
    if (/value too long for type/i.test(msg)) {
      return res.status(422).json({ detail: [{ loc: ["body"], msg: "A value is longer than allowed", type: "string_too_long" }] });
    }
    // Unique-constraint races that slipped past explicit checks
    if (/unique|duplicate key/i.test(msg)) {
      logger.warn(`Unique constraint on ${req.method} ${req.path}: ${msg}`);
      const field = /email/i.test(msg) ? "Email" : /phone/i.test(msg) ? "Phone number" : "Record";
      return res.status(400).json({ detail: `${field} already registered` });
    }

    logger.error(`Unhandled exception on ${req.method} ${req.originalUrl}:`, err);
    if (isProduction) return res.status(500).json({ detail: "Internal server error" });
    return res.status(500).json({ detail: msg, type: err?.name, traceback: err?.stack });
  });

  return app;
}
