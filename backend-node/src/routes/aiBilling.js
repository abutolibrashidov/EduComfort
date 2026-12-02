/** /ai-billing — AI credit balance and usage of institutions. */
import { createRouter } from "../lib/router.js";
import { db, findById, hydrateAll, update } from "../db/index.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { optInt, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner } from "../lib/permissions.js";

const router = createRouter();
router.use(requireUser);

async function ownInstitution(user) {
  if (!user.institution_id) throw badRequest("User not associated with an institution");
  const inst = await findById("institutions", user.institution_id);
  if (!inst) throw notFound("Institution not found");
  return inst;
}

function ownerOnly(user) {
  if (!isPlatformOwner(user)) throw forbidden("Platform Owner permission required");
}

router.get("/balance", async (req) => {
  const inst = await ownInstitution(req.user);
  return { institution_id: inst.id, institution_name: inst.name, balance: inst.ai_credits_balance || 0, currency: "USD" };
});

router.get("/usage", async (req) => {
  const inst = await ownInstitution(req.user);
  const limit = Math.min(optInt(req.query.limit) ?? 50, 500);
  const base = () => db("ai_processing_logs as l").join("books as b", "b.id", "l.book_id").where("b.institution_id", inst.id);
  const total = Number((await base().count({ c: "*" }).first())?.c || 0);
  const cost = Number((await base().sum({ s: "l.cost_usd" }).first())?.s || 0);
  const rows = hydrateAll("ai_processing_logs", await base().orderBy("l.created_at", "desc").limit(limit).select("l.*", "b.title as book_title"));
  return {
    records: rows.map((l) => ({
      id: l.id,
      date: l.created_at,
      book_title: l.book_title || "Unknown Book",
      operation: l.operation_type,
      cost: l.cost_usd || 0,
      tokens: l.tokens_used || 0,
      status: l.status,
    })),
    total_cost: cost,
    total_records: total,
  };
});

router.post("/admin/add-credits", async (req) => {
  ownerOnly(req.user);
  const d = validateBody(req.body, { institution_id: "int", amount: "numeric", note: "string?" });
  const inst = await findById("institutions", Number(d.institution_id));
  if (!inst) throw notFound("Institution not found");
  const balance = (inst.ai_credits_balance || 0) + Number(d.amount);
  if (balance < 0) throw badRequest("Balance cannot become negative");
  await update("institutions", { id: inst.id }, { ai_credits_balance: balance });
  return { message: `Added $${Number(d.amount)} to ${inst.name}`, new_balance: balance, institution_id: inst.id };
});

router.get("/admin/usage-report", async (req) => {
  ownerOnly(req.user);
  const rows = await db("institutions as i")
    .leftJoin("books as b", "b.institution_id", "i.id")
    .leftJoin("ai_processing_logs as l", "l.book_id", "b.id")
    .groupBy("i.id", "i.name", "i.ai_credits_balance")
    .orderBy("i.id")
    .select("i.id", "i.name", "i.ai_credits_balance", db.raw("coalesce(sum(l.cost_usd), 0) as total_spent"), db.raw("count(l.id) as total_jobs"));
  return rows.map((s) => ({
    institution_id: s.id,
    institution_name: s.name,
    current_balance: s.ai_credits_balance,
    total_spent: Number(s.total_spent || 0),
    total_jobs: Number(s.total_jobs || 0),
  }));
});

export default router;
