/** 12-digit access code used by students and teachers ("1234567 89012"). */
import crypto from "node:crypto";
import { db, update } from "../db/index.js";

export const CODE_LENGTH = 12;
export const CODE_SPLIT = 7;
export const CODE_ROLES = ["student", "teacher", "school_teacher"];

export const normalizeAccessCode = (value) => String(value || "").replace(/\D/g, "");

export function formatAccessCode(code) {
  if (!code) return "";
  const digits = normalizeAccessCode(code);
  return digits.length === CODE_LENGTH ? `${digits.slice(0, CODE_SPLIT)} ${digits.slice(CODE_SPLIT)}` : digits;
}

/** Unique code whose 7-digit ID prefix is unique too. */
export async function generateAccessCode(trx = db) {
  for (;;) {
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) code += crypto.randomInt(10);
    const prefix = code.slice(0, CODE_SPLIT);
    const exists = await trx("users")
      .where("access_code", code)
      .orWhere("access_code", "like", `${prefix}%`)
      .first("id");
    if (!exists) return code;
  }
}

/** Startup backfill: issue codes to students/teachers created before code sign-in. */
export async function ensureAccessCodes() {
  const users = await db("users").whereNull("access_code").whereIn("role", CODE_ROLES).select("id");
  for (const u of users) {
    await update("users", { id: u.id }, { access_code: await generateAccessCode() });
  }
  return users.length;
}
