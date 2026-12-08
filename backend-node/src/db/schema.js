/**
 * Self-healing schema setup, run on every start.
 *
 * db/schema.<dialect>.sql holds every table (first exported from the original SQLAlchemy
 * models, now edited by hand), and every statement is idempotent: missing tables and
 * indexes are created, and columns listed there but missing in the live database are added.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, isSqlite } from "./index.js";
import { logger } from "../lib/logger.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const schemaFile = path.resolve(here, "../../db", `schema.${isSqlite ? "sqlite" : "postgres"}.sql`);
const indexFile = path.resolve(here, "../../db/indexes.sql");

function splitStatements(sql) {
  // Statements end with ";" at the end of a line; DO $$ ... $$; blocks stay on one line.
  return sql
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Column definitions of a CREATE TABLE statement: { name: "name TYPE ..." } */
function columnDefs(statement) {
  const body = statement.slice(statement.indexOf("(") + 1, statement.lastIndexOf(")"));
  const defs = {};
  for (const raw of body.split(/,\s*\n/)) {
    const line = raw.trim();
    if (!line || /^(PRIMARY KEY|FOREIGN KEY|UNIQUE|CHECK|CONSTRAINT)\b/i.test(line)) continue;
    const name = line.split(/\s+/)[0].replace(/"/g, "");
    defs[name] = line;
  }
  return defs;
}

async function existingColumns(table) {
  if (isSqlite) {
    const rows = await db.raw(`PRAGMA table_xinfo("${table}")`);
    return new Set(rows.map((r) => r.name));
  }
  const res = await db.raw(
    "select column_name from information_schema.columns where table_schema = current_schema() and table_name = ?",
    [table]
  );
  return new Set(res.rows.map((r) => r.column_name));
}

export async function ensureSchema() {
  const statements = splitStatements(fs.readFileSync(schemaFile, "utf8"));
  let addedColumns = 0;

  for (const statement of statements) {
    const tableMatch = statement.match(/^CREATE TABLE IF NOT EXISTS "?(\w+)"?/);
    try {
      await db.raw(statement);
    } catch (err) {
      // Index on a column that an older table does not have yet: retried below
      if (!/^CREATE (UNIQUE )?INDEX/.test(statement)) throw err;
    }
    if (!tableMatch) continue;

    const table = tableMatch[1];
    const have = await existingColumns(table);
    for (const [name, def] of Object.entries(columnDefs(statement))) {
      if (have.has(name)) continue;
      // ADD COLUMN cannot carry NOT NULL without a default on populated tables
      // and SQLite rejects non-constant defaults such as CURRENT_TIMESTAMP there.
      let safeDef = def.replace(/\s+NOT NULL/i, "").replace(/\bSERIAL\b/, "INTEGER");
      if (isSqlite) safeDef = safeDef.replace(/\s+DEFAULT\s+\(CURRENT_TIMESTAMP\)/i, "");
      try {
        await db.raw(`ALTER TABLE "${table}" ADD COLUMN ${safeDef}`);
        addedColumns += 1;
        logger.info(`Schema: added ${table}.${name}`);
      } catch (err) {
        logger.warn(`Schema: could not add ${table}.${name} (${err.message.split("\n")[0]})`);
      }
    }
  }

  // Indexes skipped above because their column was just added
  for (const statement of statements.filter((s) => /^CREATE (UNIQUE )?INDEX/.test(s))) {
    try {
      await db.raw(statement);
    } catch (err) {
      logger.warn(`Schema: index skipped (${err.message.split("\n")[0]})`);
    }
  }

  if (addedColumns) logger.info(`Schema: ${addedColumns} missing column(s) added`);

  // Extra indexes for student lookups; a failure (e.g. duplicate rows under a unique index) must not stop startup
  for (const statement of splitStatements(fs.readFileSync(indexFile, "utf8").replace(/^--.*$/gm, ""))) {
    try {
      await db.raw(statement);
    } catch (err) {
      logger.warn(`Schema: index skipped (${err.message.split("\n")[0]})`);
    }
  }
}
