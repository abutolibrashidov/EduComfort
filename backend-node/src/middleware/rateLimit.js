import rateLimit from "express-rate-limit";

/** Per-IP limit like slowapi's "@limiter.limit('N/minute')". */
export function perMinute(limit) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: `Rate limit exceeded: ${limit} per 1 minute` },
    skip: () => process.env.NODE_ENV === "test",
  });
}
