/** /expenses — institution expenses (salary expenses mirror into teacher payments). */
import { createRouter } from "../lib/router.js";
import { db, findById, hydrateAll, insert, remove, transaction } from "../db/index.js";
import { forbidden, notFound } from "../lib/errors.js";
import { intParam, optInt, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";
import { monthRange } from "../services/stats.js";

const router = createRouter();
router.use(requireUser);

const FIELDS = ["id", "category", "amount", "description", "date", "recipient_id", "created_by_id", "institution_id", "recipient_name"];
const ADMIN_ROLES = ["super_admin", "admin", "school_owner", "institution_admin"];

function adminOnly(user) {
  if (!ADMIN_ROLES.includes(user.role) && !user.is_platform_admin) throw forbidden("Access denied");
}

const withRecipient = () =>
  db("expenses as e")
    .leftJoin("users as r", "r.id", "e.recipient_id")
    .select("e.*", db.raw("r.first_name || ' ' || coalesce(r.last_name, '') as recipient_name"));

const serialize = (rows) =>
  hydrateAll("expenses", rows).map((e) => pick({ ...e, recipient_name: e.recipient_name?.trim() || null }, FIELDS));

router.post("/", async (req) => {
  adminOnly(req.user);
  const d = validateBody(req.body, { category: "string", amount: "numeric", description: "string?", date: "string?", recipient_id: "int?" });
  const date = d.date ? new Date(d.date) : new Date();
  const recipient = d.recipient_id ? await findById("users", Number(d.recipient_id)) : null;

  const expense = await transaction(async (trx) => {
    const e = await insert(
      "expenses",
      {
        category: d.category,
        amount: Number(d.amount),
        description: d.description ?? null,
        date,
        recipient_id: recipient?.id ?? null,
        created_by_id: req.user.id,
        institution_id: req.user.institution_id,
      },
      trx
    );
    if (recipient && d.category === "salary" && ["teacher", "school_teacher"].includes(recipient.role)) {
      await insert(
        "teacher_payments",
        {
          teacher_id: recipient.id,
          amount: Number(d.amount),
          payment_date: date.toISOString().slice(0, 10),
          description: d.description ?? "Maosh (Admin tomonidan to'langan)",
          status: "completed",
          created_by_id: req.user.id,
        },
        trx
      );
    }
    return e;
  });
  return pick({ ...expense, recipient_name: recipient ? `${recipient.first_name} ${recipient.last_name}` : null }, FIELDS);
});

router.get("/", async (req) => {
  adminOnly(req.user);
  let q = withRecipient();
  if (req.user.institution_id) q = q.where("e.institution_id", req.user.institution_id);
  if (req.query.category) q = q.where("e.category", req.query.category);
  const year = optInt(req.query.year);
  const month = optInt(req.query.month);
  if (year && month) {
    const [start, end] = monthRange(new Date(Date.UTC(year, month - 1, 1)), 0);
    q = q.where("e.date", ">=", start).where("e.date", "<", end);
  } else if (year) {
    q = q.where("e.date", ">=", new Date(Date.UTC(year, 0, 1))).where("e.date", "<", new Date(Date.UTC(year + 1, 0, 1)));
  }
  return serialize(await q.orderBy("e.date", "desc"));
});

/** The current user's salary history (any role). */
router.get("/my-salary", async (req) => {
  const rows = await withRecipient().where({ "e.category": "salary", "e.recipient_id": req.user.id }).orderBy("e.date", "desc");
  return serialize(rows);
});

router.delete("/:expenseId", async (req) => {
  adminOnly(req.user);
  const e = await findById("expenses", intParam(req.params.expenseId, "expense_id"));
  if (!e) throw notFound("Xarajat topilmadi");
  if (req.user.institution_id && e.institution_id !== req.user.institution_id) throw forbidden("Access denied");
  await remove("expenses", { id: e.id });
  return { message: "Xarajat o'chirildi" };
});

export default router;
