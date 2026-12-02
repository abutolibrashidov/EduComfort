/** Keep only the listed fields (like a FastAPI response_model), defaulting missing ones to null. */
export function pick(obj, fields, defaults = {}) {
  if (!obj) return obj;
  const out = {};
  for (const f of fields) out[f] = obj[f] !== undefined ? obj[f] : (defaults[f] ?? null);
  return out;
}

export const pickAll = (rows, fields, defaults) => rows.map((r) => pick(r, fields, defaults));

/** Python-style "First Last" with missing parts dropped. */
export const fullName = (u) => (u ? `${u.first_name || ""} ${u.last_name || ""}`.trim() : null);

/** Fields never sent to clients. */
export function publicUser(user) {
  if (!user) return user;
  const { password_hash, ...rest } = user;
  return rest;
}

export const nowIso = () => new Date().toISOString();
export const today = () => new Date().toISOString().slice(0, 10);
