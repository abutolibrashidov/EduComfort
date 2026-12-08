// LOCAL TESTING ONLY: wipes every account and institution from the local SQLite database
// and creates a clean test set (password for all: Test12345):
//   platform owner, one learning center and one school, each with an admin, a teacher and a student.
// A backup copy of the database is written first, next to the original file.
// Usage (from backend-node): node scripts/reset-local-db.js
import { db, insert, isSqlite } from "../src/db/index.js";
import { settings } from "../src/config.js";
import { hashPassword } from "../src/lib/security.js";
import { generateAccessCode } from "../src/services/accessCode.js";
import { generateStudentToken } from "../src/services/users.js";
import { addStudentToGroup } from "../src/services/groups.js";

if (settings.ENVIRONMENT === "production" || !isSqlite) {
  console.error("Refusing to run: only for the local SQLite database");
  process.exit(1);
}

const PASSWORD = "Test12345";
const KEEP = new Set(["alembic_version", "platform_settings"]);

// 1. Backup
const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
const file = (await db.raw("PRAGMA database_list"))[0].file;
const backup = file.replace(/\.db$/, `.backup-${stamp}.db`);
await db.raw("VACUUM INTO ?", [backup]);
console.log(`Backup: ${backup}`);

// 2. Wipe every data table
const tables = (await db.raw("select name from sqlite_master where type='table' and name not like 'sqlite_%'")).map((t) => t.name);
await db.raw("PRAGMA foreign_keys = OFF");
for (const t of tables) if (!KEEP.has(t)) await db(t).del();
if (tables.includes("sqlite_sequence")) await db("sqlite_sequence").del();
await db.raw("PRAGMA foreign_keys = ON");

// 3. Fresh accounts
const hash = hashPassword(PASSWORD);
const owner = await insert("users", {
  first_name: "Platform", last_name: "Owner", phone_number: "+998900000000",
  role: "platform_owner", user_type: "platform", institution_id: null,
  is_super_admin: true, is_platform_admin: true, is_active: true, password_hash: hash,
});

async function institution(type, name, subdomain, phones, groupName) {
  const inst = await insert("institutions", {
    name, brand_name: name, subdomain, institution_type: type,
    subscription_tier: "basic", ai_credits_balance: 0, is_active: true,
  });
  const base = { institution_id: inst.id, is_active: true, password_hash: hash, user_type: "institution" };
  const admin = await insert("users", { ...base, first_name: name, last_name: "Admin", phone_number: phones.admin, role: "super_admin", is_super_admin: true });
  const teacher = await insert("users", { ...base, first_name: name, last_name: "Ustoz", phone_number: phones.teacher, role: "teacher", access_code: await generateAccessCode() });
  const student = await insert("users", {
    ...base, first_name: name, last_name: "Oquvchi", phone_number: phones.student, role: "student",
    access_code: await generateAccessCode(), student_token: await generateStudentToken(),
  });
  const group = await insert("groups", { name: groupName, institution_id: inst.id, teacher_id: teacher.id, status: "active", max_students: 30, current_students: 0, is_active: true });
  await addStudentToGroup(owner, group, student.id);
  return { name, type, admin, teacher, student };
}

const made = [
  await institution("CENTER", "Test Markaz", "test-markaz", { admin: "+998900000010", teacher: "+998900000011", student: "+998900000012" }, "Ingliz tili A1"),
  await institution("SCHOOL", "Test Maktab", "test-maktab", { admin: "+998900000020", teacher: "+998900000021", student: "+998900000022" }, "7-A sinf"),
];

console.log(`\nPassword for all: ${PASSWORD}`);
console.log(`Platform owner: ${owner.phone_number}`);
for (const m of made) {
  console.log(`${m.type} ${m.name}: admin ${m.admin.phone_number}, teacher ${m.teacher.phone_number}, student ${m.student.phone_number}`);
}
process.exit(0);
