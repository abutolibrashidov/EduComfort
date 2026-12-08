/** /admin/audit-logs — security events: sign-ins, registrations, password changes, impersonation. */
import { createRouter } from "../lib/router.js";
import { db, hydrate } from "../db/index.js";
import { forbidden } from "../lib/errors.js";
import { optInt } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isAdminOrHigher, isPlatformOwner } from "../lib/permissions.js";

const router = createRouter();

const name = (first, last, phone, email) => [first, last].filter(Boolean).join(" ").trim() || phone || email || null;

/** The caller's institution, newest first (platform owner: every institution). `action` may be a prefix ending in ".". */
async function listAuditLogs(req) {
  const current = req.user;
  const owner = isPlatformOwner(current);
  if (!owner && !isAdminOrHigher(current)) throw forbidden("Only administrators can view the audit log");

  const page = Math.max(1, optInt(req.query.page) || 1);
  const pageSize = Math.min(200, Math.max(1, optInt(req.query.page_size) || 50));
  const action = req.query.action ? String(req.query.action) : null;
  const userId = optInt(req.query.user_id);

  let q = db("audit_logs as a")
    .leftJoin("users as s", "s.id", "a.user_id")
    .leftJoin("users as ac", "ac.id", "a.actor_id");
  if (!owner) q = q.where("a.institution_id", current.institution_id);
  if (action) q = action.endsWith(".") ? q.where("a.action", "like", `${action}%`) : q.where("a.action", action);
  if (userId) q = q.where("a.user_id", userId);

  const [{ total }] = await q.clone().count({ total: "*" });
  const rows = await q
    .orderBy([{ column: "a.created_at", order: "desc" }, { column: "a.id", order: "desc" }])
    .offset((page - 1) * pageSize)
    .limit(pageSize)
    .select(
      "a.*",
      "s.first_name as s_first", "s.last_name as s_last", "s.phone_number as s_phone", "s.email as s_email", "s.role as s_role",
      "ac.first_name as ac_first", "ac.last_name as ac_last", "ac.phone_number as ac_phone", "ac.email as ac_email"
    );

  return {
    total: Number(total),
    page,
    page_size: pageSize,
    items: rows.map((r) => {
      const log = hydrate("audit_logs", r);
      return {
        id: log.id,
        action: log.action,
        created_at: log.created_at,
        user_id: log.user_id,
        user_name: log.user_id ? name(r.s_first, r.s_last, r.s_phone, r.s_email) : null,
        user_role: r.s_role || null,
        actor_id: log.actor_id,
        actor_name: log.actor_id ? name(r.ac_first, r.ac_last, r.ac_phone, r.ac_email) : null,
        ip: log.ip,
        user_agent: log.user_agent,
        details: log.details,
      };
    }),
  };
}
router.get("/", requireUser, listAuditLogs);
router.get("", requireUser, listAuditLogs);

export default router;
