/** /courses — public marketplace view of active groups across institutions. */
import { createRouter } from "../lib/router.js";
import { db, hydrateAll, where } from "../db/index.js";
import { optInt } from "../lib/params.js";

const router = createRouter();

router.get("/public", async (req) => {
  const limit = Math.min(optInt(req.query.limit) ?? 20, 200);
  let q = db("groups as g")
    .join("institutions as i", "i.id", "g.institution_id")
    .join("subjects as s", "s.id", "g.subject_id")
    .join("users as t", "t.id", "g.teacher_id")
    .where("g.is_active", where("groups", { is_active: true }).is_active)
    .where("i.is_active", where("institutions", { is_active: true }).is_active);
  const subjectId = optInt(req.query.subject_id);
  if (subjectId) q = q.where("g.subject_id", subjectId);
  const rows = hydrateAll(
    "groups",
    await q.limit(limit).select("g.*", "s.name as subject_name", "i.name as inst_name", "i.brand_name", "i.logo_url", "t.first_name", "t.last_name")
  );
  return rows.map((g) => ({
    id: g.id,
    name: g.name,
    subject_name: g.subject_name,
    level: g.level || "N/A",
    institution_name: g.brand_name || g.inst_name,
    institution_logo: g.logo_url ?? null,
    teacher_name: `${g.first_name} ${g.last_name || ""}`.trim(),
    teacher_id: g.teacher_id,
    days: g.days_of_week ?? null,
    time: g.start_time ? String(g.start_time).slice(0, 5) : "TBA",
    price: g.monthly_fee ?? 99.0,
    seats_available: Math.max(0, (g.max_students ?? 30) - (g.current_students ?? 0)),
  }));
});

export default router;
