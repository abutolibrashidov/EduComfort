/**
 * Small key-value store with TTL: Redis when REDIS_URL is set, otherwise an
 * in-process map (fine for a single server; use Redis when running several).
 */
import Redis from "ioredis";
import { settings } from "../config.js";
import { logger } from "./logger.js";

let redis = null;
if (settings.REDIS_URL) {
  redis = new Redis(settings.REDIS_URL, { maxRetriesPerRequest: 2 });
  redis.on("error", (err) => logger.warn(`Redis: ${err.message}`));
}

const memory = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of memory) if (v.expires && v.expires < now) memory.delete(k);
}, 60_000).unref();

function memGet(key) {
  const entry = memory.get(key);
  if (!entry) return null;
  if (entry.expires && entry.expires < Date.now()) {
    memory.delete(key);
    return null;
  }
  return entry.value;
}

export const kv = {
  usesRedis: Boolean(redis),
  redis,
  async get(key) {
    return redis ? redis.get(key) : memGet(key);
  },
  async setex(key, seconds, value) {
    if (redis) return redis.setex(key, seconds, value);
    memory.set(key, { value: String(value), expires: Date.now() + seconds * 1000 });
  },
  async set(key, value) {
    if (redis) return redis.set(key, value);
    memory.set(key, { value: String(value), expires: null });
  },
  async del(key) {
    if (redis) return redis.del(key);
    memory.delete(key);
  },
  /** Atomically claim `key` for `seconds`; false when someone already holds it. */
  async claim(key, seconds) {
    if (redis) return (await redis.set(key, "1", "EX", seconds, "NX")) === "OK";
    if (memGet(key) !== null) return false;
    memory.set(key, { value: "1", expires: Date.now() + seconds * 1000 });
    return true;
  },
  async incr(key, ttlSeconds) {
    if (redis) {
      const n = await redis.incr(key);
      if (n === 1 && ttlSeconds) await redis.expire(key, ttlSeconds);
      return n;
    }
    const n = (parseInt(memGet(key) || "0", 10) || 0) + 1;
    const expires = memory.get(key)?.expires ?? (ttlSeconds ? Date.now() + ttlSeconds * 1000 : null);
    memory.set(key, { value: String(n), expires });
    return n;
  },
};
