import { validationError } from "./errors.js";

/** Parse an integer path/query value; 422 like FastAPI when it is not one. */
export function intParam(value, name = "id", { optional = false, location = "path" } = {}) {
  const fail = (msg, type) => {
    const err = validationError([[name, msg, type]]);
    err.detail[0].loc[0] = location;
    return err;
  };
  if (value === undefined || value === null || value === "") {
    if (optional) return null;
    throw fail("Field required", "missing");
  }
  const n = Number(value);
  if (!Number.isInteger(n)) throw fail("Input should be a valid integer, unable to parse string as an integer", "int_parsing");
  return n;
}

export function optInt(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

export function optFloat(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function optBool(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value === "boolean") return value;
  return ["true", "1", "yes", "on"].includes(String(value).toLowerCase());
}

/** Pagination with FastAPI-style defaults. */
export function paging(query, { skip = 0, limit = 100, max = 1000 } = {}) {
  const s = Math.max(0, optInt(query.skip) ?? skip);
  const l = Math.min(max, Math.max(1, optInt(query.limit) ?? limit));
  return { skip: s, limit: l };
}

/**
 * Minimal body validation in FastAPI's 422 format.
 * spec: { field: "string" | "string?" | "number" | "int" | "bool" | "array" | "object" | ... }
 */
export function validateBody(body, spec) {
  const errors = [];
  const data = body && typeof body === "object" ? body : {};
  for (const [field, rule] of Object.entries(spec)) {
    const optional = rule.endsWith("?");
    const type = rule.replace("?", "");
    const value = data[field];
    if (value === undefined || value === null) {
      if (!optional) errors.push([field, "Field required", "missing"]);
      continue;
    }
    const ok =
      (type === "string" && typeof value === "string") ||
      (type === "number" && typeof value === "number" && Number.isFinite(value)) ||
      (type === "numeric" && Number.isFinite(Number(value))) ||
      (type === "int" && Number.isInteger(Number(value))) ||
      (type === "bool" && (typeof value === "boolean" || value === 0 || value === 1)) ||
      (type === "array" && Array.isArray(value)) ||
      (type === "object" && typeof value === "object" && !Array.isArray(value)) ||
      type === "any";
    if (!ok) errors.push([field, `Input should be a valid ${type}`, `${type}_type`]);
  }
  if (errors.length) throw validationError(errors);
  return data;
}
