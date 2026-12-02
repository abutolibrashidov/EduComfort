/** /payments — student payments and teacher salaries. */
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, hydrate, hydrateAll, insert, update, updateById, remove, transaction } from "../db/index.js";
import { forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt, optFloat, paging, validateBody } from "../lib/params.js";
import { pick } from "../lib/serialize.js";
import { requireUser } from "../middleware/auth.js";

const router = createRouter();
router.use(requireUser);

const FINANCE_ROLES = ["super_admin", "admin", "staff", "institution_admin", "school_owner", "school_principal"];
const PAYMENT_FIELDS = [
  "id", "student_id", "amount", "payment_method", "payment_date", "description", "status",
  "created_at", "updated_at", "student_name", "commission_amount",
];
const TEACHER_PAYMENT_FIELDS = ["id", "teacher_id", "amount", "payment_date", "status", "description", "created_at"];

const isFinanceUser = (u) => Boolean(u.is_platform_admin) || FINANCE_ROLES.includes(u.role);
const isAdminRole = (u) => ["super_admin", "admin"].includes(u.role);

/** Finance staff see their institution's payments; everyone else only their own. */
function scopedPayments(user) {
  const q = db("payments as p").leftJoin("users as u", "u.id", "p.student_id");
  if (user.is_platform_admin) return q;
  if (isFinanceUser(user) && user.institution_id) return q.where("u.institution_id", user.institution_id);
  return q.where("p.student_id", user.id);
}

const paymentCols = ["p.*", db.raw("u.first_name || ' ' || coalesce(u.last_name, '') as student_name")];

function serializePayment(row) {
  const p = hydrate("payments", row);
  return pick({ ...p, student_name: row.student_name?.trim() ?? null, commission_amount: p.commission_amount ?? 0 }, PAYMENT_FIELDS);
}

/** One calendar month later, clamping the day (Jan 31 -> Feb 28). */
function addOneMonth(d) {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes()));
}

async function teacherInScope(user, teacherId) {
  const teacher = await findById("users", teacherId);
  if (!teacher) throw notFound("Teacher not found");
  if (!user.is_platform_admin && teacher.institution_id !== user.institution_id) throw forbidden("Access denied");
  return teacher;
}

router.post("/", async (req) => {
  const u = req.user;
  if (!["super_admin", "admin", "staff"].includes(u.role) && !u.is_platform_admin) throw forbidden("Access denied");
  const d = validateBody(req.body, {
    student_id: "int", amount: "numeric", payment_method: "string", payment_date: "string", description: "string?", status: "string?",
  });
  const student = await findById("users", Number(d.student_id));
  if (!student) throw notFound("Talaba topilmadi");
  if (!u.is_platform_admin && u.institution_id && student.institution_id !== u.institution_id) {
    throw forbidden("Bu talaba sizning markazingizga tegishli emas");
  }
  const amount = Number(d.amount);
  let commission = 0;
  if (student.institution_id) {
    const inst = await findById("institutions", student.institution_id);
    if (inst) commission = amount * (inst.commission_rate ?? 0.1);
  }

  const payment = await transaction(async (trx) => {
    const p = await insert(
      "payments",
      {
        student_id: student.id,
        amount,
        payment_method: d.payment_method,
        payment_date: d.payment_date.slice(0, 10),
        description: d.description ?? null,
        status: d.status || "completed",
        commission_amount: commission,
      },
      trx
    );
    // Paying reactivates the student and moves the next due date (10th of the month) forward
    let next;
    if (student.next_payment_date) next = addOneMonth(new Date(student.next_payment_date));
    else {
      const now = new Date();
      const tenth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 10));
      next = now.getUTCDate() <= 10 ? tenth : addOneMonth(tenth);
    }
    const patch = { is_active: true, next_payment_date: next };
    if (!student.monthly_fee) patch.monthly_fee = Math.round(amount);
    await update("users", { id: student.id }, patch, trx);
    return p;
  });
  return pick({ ...payment, student_name: `${student.first_name} ${student.last_name}` }, PAYMENT_FIELDS);
});

router.get("/", async (req) => {
  const { skip, limit } = paging(req.query, { limit: 100 });
  let q = scopedPayments(req.user).select(paymentCols);
  if (req.query.status) q = q.where("p.status", req.query.status);
  const sid = optInt(req.query.student_id);
  if (sid) q = q.where("p.student_id", sid);
  return (await q.orderBy("p.id", "desc").offset(skip).limit(limit)).map(serializePayment);
});

// Teacher salary routes before /:paymentId
router.get("/teacher/salary", async (req) => {
  const u = req.user;
  if (!["teacher", "school_teacher", "admin", "super_admin"].includes(u.role) && !u.is_platform_admin) throw forbidden("Access denied");
  let target = u.id;
  const tid = optInt(req.query.teacher_id);
  if (tid) {
    if (isAdminRole(u) || u.is_platform_admin) target = (await teacherInScope(u, tid)).id;
    else if (tid !== u.id) throw forbidden("Access denied");
  }
  const rows = await db("teacher_payments").where("teacher_id", target).orderBy("payment_date", "desc");
  return hydrateAll("teacher_payments", rows).map((p) => pick(p, TEACHER_PAYMENT_FIELDS));
});

async function teacherStudentPayments(teacherId) {
  const studentIds = db("group_students").whereIn("group_id", db("groups").where("teacher_id", teacherId).select("id")).select("student_id");
  const rows = await db("payments as p")
    .leftJoin("users as u", "u.id", "p.student_id")
    .whereIn("p.student_id", studentIds)
    .orderBy("p.payment_date", "desc")
    .select(paymentCols);
  return rows.map(serializePayment);
}

router.get("/teacher/students", async (req) => {
  const u = req.user;
  if (!["teacher", "school_teacher", "admin", "super_admin"].includes(u.role) && !u.is_platform_admin) throw forbidden("Access denied");
  let target = u.id;
  const tid = optInt(req.query.teacher_id);
  if (tid) {
    if (isAdminRole(u) || u.is_platform_admin) target = (await teacherInScope(u, tid)).id;
    else if (tid !== u.id) throw forbidden("Access denied");
  }
  return teacherStudentPayments(target);
});

/** Record a salary payment; it is mirrored into expenses (the finance source of truth). */
router.post("/teacher/salary", async (req) => {
  const u = req.user;
  if (!isAdminRole(u) && !u.is_platform_admin) throw forbidden("Access denied");
  const d = validateBody(req.body, { teacher_id: "int", amount: "numeric", payment_date: "string", description: "string?" });
  const teacher = await teacherInScope(u, Number(d.teacher_id));
  const payment = await transaction(async (trx) => {
    const p = await insert(
      "teacher_payments",
      {
        teacher_id: teacher.id,
        amount: Number(d.amount),
        payment_date: d.payment_date.slice(0, 10),
        description: d.description ?? null,
        created_by_id: u.id,
      },
      trx
    );
    await insert(
      "expenses",
      {
        category: "salary",
        amount: Number(d.amount),
        date: new Date(d.payment_date),
        description: d.description || "Maosh (O'qituvchi to'lovlari sahifasidan)",
        recipient_id: teacher.id,
        created_by_id: u.id,
        institution_id: teacher.institution_id ?? u.institution_id,
      },
      trx
    );
    return p;
  });
  return pick(payment, TEACHER_PAYMENT_FIELDS);
});

async function adminTeacher(req) {
  const u = req.user;
  if (!isAdminRole(u) && !u.is_platform_admin) throw forbidden("Access denied");
  const teacherId = intParam(req.params.teacherId, "teacher_id");
  if (!u.is_platform_admin && u.institution_id) {
    const t = await findById("users", teacherId);
    if (!t || t.institution_id !== u.institution_id) throw forbidden("Bu o'qituvchi sizning markazingizga tegishli emas");
  }
  return teacherId;
}

router.get("/admin/teachers/:teacherId/salaries", async (req) => {
  const teacherId = await adminTeacher(req);
  const rows = await db("teacher_payments").where("teacher_id", teacherId).orderBy("payment_date", "desc");
  return hydrateAll("teacher_payments", rows).map((p) => pick(p, TEACHER_PAYMENT_FIELDS));
});

router.get("/admin/teachers/:teacherId/student-payments", async (req) => teacherStudentPayments(await adminTeacher(req)));

router.put("/admin/teacher-payment/:id", async (req) => {
  const u = req.user;
  if (!isAdminRole(u) && !u.is_platform_admin) throw forbidden("Access denied");
  const amount = optFloat(req.query.amount ?? req.body?.amount);
  if (amount == null) throw validationError([["amount", "Field required", "missing"]]);
  const p = await findById("teacher_payments", intParam(req.params.id, "id"));
  if (!p) throw notFound("Payment not found");
  await teacherInScope(u, p.teacher_id);
  return pick(await updateById("teacher_payments", p.id, { amount }), TEACHER_PAYMENT_FIELDS);
});

async function scopedPayment(req) {
  const row = await scopedPayments(req.user).where("p.id", intParam(req.params.paymentId, "payment_id")).select(paymentCols).first();
  if (!row) throw notFound("To'lov topilmadi");
  return row;
}

router.get("/:paymentId", async (req) => serializePayment(await scopedPayment(req)));

router.patch("/:paymentId", async (req) => {
  if (!isFinanceUser(req.user)) throw forbidden("Access denied");
  const row = await scopedPayment(req);
  const patch = {};
  for (const k of ["status", "amount", "payment_method", "payment_date", "description"]) {
    if (req.body?.[k] !== undefined) patch[k] = req.body[k];
  }
  if (patch.amount != null) patch.amount = Number(patch.amount);
  await update("payments", { id: row.id }, patch);
  return serializePayment(await scopedPayment(req));
});

router.delete("/:paymentId", async (req) => {
  if (!isFinanceUser(req.user)) throw forbidden("Access denied");
  const row = await scopedPayment(req);
  await db("monthly_fees").where("payment_id", row.id).update({ payment_id: null, status: "pending", paid_at: null });
  await remove("payments", { id: row.id });
  return { message: "To'lov muvoqiyatli o'chirildi", id: row.id };
});

export default router;
