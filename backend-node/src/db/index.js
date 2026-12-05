/**
 * Database access shared with the legacy FastAPI backend.
 *
 * The schema (tables, columns, Python-side defaults, enum storage) was exported
 * from the SQLAlchemy models into db/columns.json and db/enums.json, so rows
 * written here read back identically in either backend:
 *   - booleans, JSON and enum columns are converted on the way in and out
 *   - SQLAlchemy `default=` values (which never reached the DDL) are applied on insert
 *   - `onupdate=func.now()` columns are refreshed on update
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import knexFactory from "knex";
import BetterSqlite3Client from "knex/lib/dialects/better-sqlite3/index.js";
import pg from "pg";
import { settings } from "../config.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaDir = path.resolve(here, "../../db");

export const columns = JSON.parse(fs.readFileSync(path.join(schemaDir, "columns.json"), "utf8"));
const enumMaps = JSON.parse(fs.readFileSync(path.join(schemaDir, "enums.json"), "utf8"));

// Stored enum name -> API value, and the reverse
const enumOut = {};
const enumIn = {};
for (const [table, cols] of Object.entries(enumMaps)) {
  for (const [col, map] of Object.entries(cols)) {
    enumOut[`${table}.${col}`] = map;
    const rev = {};
    for (const [name, value] of Object.entries(map)) {
      rev[value] = name;
      rev[name] = name;
      rev[String(value).toLowerCase()] = name;
    }
    enumIn[`${table}.${col}`] = rev;
  }
}

function pad(n, w = 2) {
  return String(n).padStart(w, "0");
}

/** SQLAlchemy's SQLite DateTime format: "YYYY-MM-DD HH:MM:SS.ffffff" (UTC). */
export function sqliteDateTime(d) {
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}.${pad(d.getUTCMilliseconds(), 3)}000`
  );
}

class SqliteClient extends BetterSqlite3Client {
  _formatBindings(bindings) {
    if (!bindings) return [];
    return bindings.map((b) => {
      if (b instanceof Date) return sqliteDateTime(b);
      if (typeof b === "boolean") return Number(b);
      if (b !== null && typeof b === "object" && !Buffer.isBuffer(b)) return JSON.stringify(b);
      return b;
    });
  }
}

// Postgres: keep DATE/TIME as plain strings, read bigint counts as numbers
pg.types.setTypeParser(1082, (v) => v); // date
pg.types.setTypeParser(1083, (v) => v); // time
pg.types.setTypeParser(20, (v) => parseInt(v, 10)); // int8
pg.types.setTypeParser(1700, (v) => parseFloat(v)); // numeric
pg.types.setTypeParser(1114, (v) => new Date(v.replace(" ", "T") + "Z")); // timestamp without tz is UTC
pg.defaults.parseInputDatesAsUTC = true;

function buildKnex(url) {
  if (url.startsWith("sqlite")) {
    let file = url.replace(/^sqlite:\/\/\/?/, "");
    if (!path.isAbsolute(file)) file = path.resolve(process.cwd(), file);
    return knexFactory({
      client: SqliteClient,
      connection: { filename: file },
      useNullAsDefault: true,
      pool: {
        afterCreate(conn, done) {
          conn.pragma("foreign_keys = ON");
          conn.pragma("journal_mode = WAL");
          // Wait for a concurrent writer instead of failing the save with SQLITE_BUSY
          conn.pragma("busy_timeout = 5000");
          conn.pragma("synchronous = NORMAL");
          done();
        },
      },
    });
  }
  const connectionString = url.replace(/^postgres(ql)?(\+\w+)?:/, "postgresql:");
  const needsSsl = /sslmode=require|neon\.tech|supabase/.test(connectionString);
  return knexFactory({
    client: "pg",
    connection: {
      connectionString,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      // A runaway query or a transaction left open must not hold locks on student rows forever
      statement_timeout: 60_000,
      idle_in_transaction_session_timeout: 60_000,
      application_name: "educomfort-api",
    },
    pool: { min: 0, max: Number(process.env.DB_POOL_MAX) || 10, idleTimeoutMillis: 30000 },
    acquireConnectionTimeout: 15_000,
  });
}

export const db = buildKnex(settings.DATABASE_URL);
export const isSqlite = settings.DATABASE_URL.startsWith("sqlite");

// ───────────────────────── row conversion ─────────────────────────

function toIso(value) {
  if (value == null) return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "number") return new Date(value).toISOString();
  // SQLite keeps naive UTC timestamps; mark them as UTC like Postgres timestamptz output
  const s = String(value).replace(" ", "T");
  return /(Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s}Z`;
}

/** Convert a raw DB row of `table` into the shape the API returns. */
export function hydrate(table, row) {
  if (!row) return row;
  const meta = columns[table];
  if (!meta) return row;
  const out = { ...row };
  for (const [col, value] of Object.entries(row)) {
    const info = meta[col];
    if (!info || value == null) continue;
    switch (info.type) {
      case "Boolean":
        out[col] = value === true || value === 1 || value === "1" || value === "t" || value === "true";
        break;
      case "JSON":
        if (typeof value === "string") {
          try {
            out[col] = JSON.parse(value);
          } catch {
            out[col] = value;
          }
        }
        break;
      case "DateTime":
        out[col] = toIso(value);
        break;
      case "Date":
        out[col] = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
        break;
      case "Time":
        out[col] = String(value).replace(/\.0+$/, "");
        break;
      case "Enum": {
        const map = enumOut[`${table}.${col}`];
        if (map && map[value] !== undefined) out[col] = map[value];
        break;
      }
      default:
        break;
    }
  }
  return out;
}

export function hydrateAll(table, rows) {
  return rows.map((r) => hydrate(table, r));
}

/** Convert API-shaped values into what the column stores. Unknown keys are dropped. */
export function dehydrate(table, data) {
  const meta = columns[table];
  if (!meta) return data;
  const out = {};
  for (const [col, value] of Object.entries(data)) {
    const info = meta[col];
    if (!info || value === undefined) continue;
    if (value === null) {
      out[col] = null;
      continue;
    }
    switch (info.type) {
      case "JSON":
        out[col] = JSON.stringify(value);
        break;
      case "Boolean":
        out[col] = isSqlite ? (value ? 1 : 0) : Boolean(value);
        break;
      case "Enum": {
        const map = enumIn[`${table}.${col}`];
        out[col] = map ? (map[value] ?? map[String(value).toLowerCase()] ?? value) : value;
        break;
      }
      case "DateTime":
        out[col] = value instanceof Date ? value : new Date(value);
        if (Number.isNaN(out[col].getTime())) out[col] = value;
        break;
      case "Date":
        out[col] = value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
        break;
      case "Time": {
        const m = String(value).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
        out[col] = m ? `${m[1].padStart(2, "0")}:${m[2]}:${m[3] || "00"}` : value;
        break;
      }
      default:
        out[col] = value;
    }
  }
  return out;
}

/** Stored form of an enum value, for use in where clauses. */
export function enumValue(table, col, value) {
  const map = enumIn[`${table}.${col}`];
  return map ? (map[value] ?? map[String(value).toLowerCase()] ?? value) : value;
}

function applyDefaults(table, data) {
  const meta = columns[table] || {};
  const out = { ...data };
  for (const [col, info] of Object.entries(meta)) {
    if (out[col] !== undefined || col === "id") continue;
    if (info.default === "$now") out[col] = new Date();
    else if (info.default !== undefined) out[col] = info.default;
    else if (info.default_fn === "date.today") out[col] = new Date().toISOString().slice(0, 10);
    else if (info.server_default && info.type === "DateTime") out[col] = new Date();
  }
  return out;
}

// ───────────────────────── query helpers ─────────────────────────

/** Where-clause values in stored form (booleans, enums). */
export function where(table, conditions) {
  const out = {};
  for (const [k, v] of Object.entries(conditions)) {
    if (v === undefined) continue;
    const info = columns[table]?.[k];
    if (info?.type === "Enum") out[k] = enumValue(table, k, v);
    else if (info?.type === "Boolean" && v !== null) out[k] = isSqlite ? (v ? 1 : 0) : Boolean(v);
    else out[k] = v;
  }
  return out;
}

export async function findOne(table, conditions, trx = db) {
  const row = await trx(table).where(where(table, conditions)).first();
  return hydrate(table, row) || null;
}

export async function findById(table, id, trx = db) {
  if (id == null) return null;
  return findOne(table, { id }, trx);
}

export async function findMany(table, conditions = {}, { orderBy, limit, offset } = {}, trx = db) {
  let q = trx(table).where(where(table, conditions));
  if (orderBy) {
    for (const o of [].concat(orderBy)) {
      const [col, dir] = o.split(" ");
      q = q.orderBy(col, dir || "asc");
    }
  }
  if (limit != null) q = q.limit(limit);
  if (offset) q = q.offset(offset);
  return hydrateAll(table, await q);
}

export async function insert(table, data, trx = db) {
  const row = dehydrate(table, applyDefaults(table, data));
  const [res] = await trx(table).insert(row).returning("id");
  const id = typeof res === "object" ? res.id : res;
  return findById(table, id, trx);
}

export async function insertMany(table, rows, trx = db) {
  if (!rows.length) return;
  const prepared = rows.map((r) => dehydrate(table, applyDefaults(table, r)));
  // SQLite caps bound variables per statement; insert in chunks
  for (let i = 0; i < prepared.length; i += 100) {
    await trx(table).insert(prepared.slice(i, i + 100));
  }
}

export async function update(table, conditions, data, trx = db) {
  const meta = columns[table] || {};
  const patch = { ...data };
  for (const [col, info] of Object.entries(meta)) {
    if (info.onupdate === "$now" && patch[col] === undefined) patch[col] = new Date();
  }
  const row = dehydrate(table, patch);
  if (!Object.keys(row).length) return 0;
  return trx(table).where(where(table, conditions)).update(row);
}

export async function updateById(table, id, data, trx = db) {
  await update(table, { id }, data, trx);
  return findById(table, id, trx);
}

export async function remove(table, conditions, trx = db) {
  return trx(table).where(where(table, conditions)).del();
}

export async function count(query) {
  const res = await query.clone().clearSelect().clearOrder().count({ c: "*" }).first();
  return Number(res?.c || 0);
}

/** Case-insensitive equality that works on both SQLite and Postgres. */
export function lowerEq(q, col, value) {
  return q.whereRaw(`lower(${col}) = ?`, [String(value).toLowerCase()]);
}

/** Case-insensitive LIKE. */
export function ilike(col, value) {
  return [isSqlite ? `${col} LIKE ?` : `${col} ILIKE ?`, [`%${value}%`]];
}

export function transaction(fn) {
  return db.transaction(fn);
}
