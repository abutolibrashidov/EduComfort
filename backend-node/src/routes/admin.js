/** /admin — admin dashboard statistics, school promotion, attendance history, unenrolled students. */
import { createRouter } from "../lib/router.js";
import { db, findById, findOne, insert, update, where, enumValue, hydrateAll, transaction } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, optInt } from "../lib/params.js";
import { logger } from "../lib/logger.js";
import { requireUser } from "../middleware/auth.js";
import { isAdminOrHigher, isSchoolLeadership, isPlatformOwner } from "../lib/permissions.js";
import { generateAccessCode, CODE_ROLES } from "../services/accessCode.js";
import { attendanceRate, paymentCollectionRate, courseCompletionRate, revenueSummary } from "../services/stats.js";

const router = createRouter();
router.use(requireUser);

/**
 * Promote every active student of a grade (in the current year) to the next grade in the
 * next year. Past grade 11 they graduate. Missing next grade levels are created.
 */
export async function promoteStudents({ institutionId, currentYearId, nextYearId, gradeLevelId }) {
  const currentGrade = await findOne("grade_levels", { id: gradeLevelId, institution_id: institutionId });
  if (!currentGrade) throw notFound("Current grade level not found");
  const nextYear = await findOne("academic_years", { id: nextYearId, institution_id: institutionId });
  if (!nextYear) throw notFound("Next academic year not found");

  const nextSeq = (currentGrade.sequence || 0) + 1;
  return transaction(async (trx) => {
    let nextGrade = null;
    if (nextSeq <= 11) {
      nextGrade =
        (await findOne("grade_levels", { sequence: nextSeq, institution_id: institutionId }, trx)) ||
        (await insert("grade_levels", { institution_id: institutionId, name: `Level ${nextSeq}`, sequence: nextSeq }, trx));
    }
    const enrollments = await trx("enrollments").where({
      institution_id: institutionId,
      academic_year_id: currentYearId,
      grade_level_id: gradeLevelId,
      status: "active",
    });
    if (!enrollments.length) return { message: "No active students found to promote", promoted_count: 0, graduated_count: 0 };

    let promoted = 0;
    let graduated = 0;
    for (const e of enrollments) {
      if (!nextGrade) {
        await update("enrollments", { id: e.id }, { status: "graduated" }, trx);
        graduated += 1;
      } else {
        await update("enrollments", { id: e.id }, { status: "promoted" }, trx);
        await insert(
          "enrollments",
          { student_id: e.student_id, academic_year_id: nextYearId, grade_level_id: nextGrade.id, institution_id: institutionId, status: "active" },
          trx
        );
        promoted += 1;
      }
    }
    logger.info(`Promoted ${promoted} and graduated ${graduated} students from ${currentGrade.name}`);
    return { message: "Promotion successful", promoted_count: promoted, graduated_count: graduated };
  });
}

router.post("/promote", async (req) => {
  if (!isSchoolLeadership(req.user)) throw forbidden("Access denied. Requires School Leadership role.");
  const b = req.body || {};
  const ids = {};
  for (const f of ["current_year_id", "next_year_id", "grade_level_id"]) {
    ids[f] = optInt(b[f]);
    if (ids[f] == null) throw validationError([[f, "Field required", "missing"]]);
  }
  const institutionId = req.user.institution_id;
  if (!institutionId) throw badRequest("Must belong to an institution");
  const inst = await findById("institutions", institutionId);
  if (!inst || inst.institution_type !== "SCHOOL") throw badRequest("Student promotion is only available for Private Schools");
  return promoteStudents({
    institutionId,
    currentYearId: ids.current_year_id,
    nextYearId: ids.next_year_id,
    gradeLevelId: ids.grade_level_id,
  });
});

router.get("/dashboard-stats", async (req) => {
  const u = req.user;
  if (!isAdminOrHigher(u)) throw forbidden("Access denied");
  const institutionId = u.institution_id;

  const users = () => {
    const q = db("users").where(where("users", { is_active: true }));
    return institutionId ? q.where("institution_id", institutionId) : q;
  };
  const countOf = async (q) => Number((await q.count({ c: "*" }).first())?.c || 0);

  let institutionType = "CENTER";
  let activeYear = null;
  if (institutionId) {
    const inst = await findById("institutions", institutionId);
    if (inst) {
      institutionType = inst.institution_type;
      if (institutionType === "SCHOOL") {
        activeYear = await db("academic_years")
          .where({ institution_id: institutionId, ...where("academic_years", { is_active: true }) })
          .orderBy("start_date", "desc")
          .first();
      }
    }
  }

  let totalStudents;
  let totalGroups;
  if (institutionType === "SCHOOL" && activeYear) {
    totalStudents = await countOf(db("enrollments").where({ institution_id: institutionId, academic_year_id: activeYear.id, status: "active" }));
    totalGroups = await countOf(db("grade_levels").where({ institution_id: institutionId }));
  } else {
    totalStudents = await countOf(users().where("role", "student"));
    // Every group that exists (upcoming, active, ...), not only those already marked "active"
    let g = db("groups").where("is_active", where("groups", { is_active: true }).is_active);
    if (institutionId) g = g.where("institution_id", institutionId);
    totalGroups = await countOf(g);
  }
  const totalTeachers = await countOf(users().whereIn("role", ["teacher", "school_teacher"]));
  const totalStaff = await countOf(users().whereIn("role", ["admin", "super_admin"]));

  const rev = await revenueSummary(institutionId);

  // Salary payments sync into expenses, so expenses alone avoid double counting
  let exp = db("expenses");
  if (institutionId) exp = exp.where("institution_id", institutionId);
  const totalExpenses = Number((await exp.sum({ s: "amount" }).first())?.s || 0);

  const recent = hydrateAll("users", await users().orderBy("created_at", "desc").limit(5));
  return {
    metrics: {
      total_students: totalStudents,
      total_teachers: totalTeachers,
      total_staff: totalStaff,
      total_groups: totalGroups,
      total_revenue: rev.total_revenue,
      total_expenses: totalExpenses,
      net_profit: rev.total_revenue - totalExpenses,
      current_month_revenue: rev.current_month_revenue,
      last_month_revenue: rev.last_month_revenue,
      revenue_growth: rev.revenue_growth,
      monthly_stats: rev.monthly_stats,
      attendance_rate: await attendanceRate({ institutionId }),
      collection_rate: await paymentCollectionRate({ institutionId }),
      completion_rate: await courseCompletionRate({ institutionId }),
    },
    recent_users: recent.map((r) => ({
      id: r.id,
      name: `${r.first_name} ${r.last_name}`,
      email: r.email,
      role: r.role,
      created_at: r.created_at,
    })),
  };
});

/** Attendance grid for the last 30 class dates of a group. */
router.get("/groups/:groupId/attendance/history", async (req) => {
  if (!isAdminOrHigher(req.user)) throw forbidden("Access denied");
  const groupId = intParam(req.params.groupId, "group_id");
  const group = await findById("groups", groupId);
  if (!group) throw notFound("Group not found");
  if (req.user.institution_id && group.institution_id !== req.user.institution_id) throw forbidden("Access denied");

  const students = await db("group_students as gs")
    .join("users as u", "u.id", "gs.student_id")
    .where("gs.group_id", groupId)
    .where("gs.is_active", where("group_students", { is_active: true }).is_active)
    .select("u.id", "u.first_name", "u.last_name");

  const dateRows = await db("attendance").where("group_id", groupId).distinct("date").orderBy("date", "desc").limit(30);
  const dates = dateRows.map((d) => String(d.date).slice(0, 10)).sort();

  const recordMap = new Map();
  if (dates.length) {
    const records = hydrateAll("attendance", await db("attendance").where("group_id", groupId).whereIn("date", dateRows.map((d) => d.date)));
    for (const r of records) recordMap.set(`${r.student_id}|${r.date}`, r.status);
  }
  return {
    group_id: groupId,
    dates,
    students: students.map((s) => ({
      student_id: s.id,
      student_name: `${s.first_name} ${s.last_name}`,
      attendance: Object.fromEntries(dates.map((d) => [d, recordMap.get(`${s.id}|${d}`) || "unmarked"])),
    })),
  };
});

/**
 * Approve a pending sign-up (public /profile-setup creates inactive students):
 * activate it in the admin's institution and issue its access code.
 */
router.post("/approve/:userId", async (req) => {
  const u = req.user;
  if (!isAdminOrHigher(u) && !isPlatformOwner(u) && u.role !== "staff") throw forbidden("Access denied");
  const target = await findById("users", intParam(req.params.userId, "user_id"));
  if (!target) throw notFound("User not found");
  if (!isPlatformOwner(u) && target.institution_id != null && target.institution_id !== u.institution_id) {
    throw forbidden("Access denied: user belongs to a different institution");
  }
  if (target.is_active) return { message: "User is already active", user_id: target.id };
  const patch = { is_active: true, institution_id: target.institution_id ?? u.institution_id };
  if (CODE_ROLES.includes(target.role) && !target.access_code) patch.access_code = await generateAccessCode();
  await update("users", { id: target.id }, patch);
  return { message: "User approved", user_id: target.id, access_code: patch.access_code ?? target.access_code ?? null };
});

/** Students without an active enrollment in the current academic year. */
router.get("/unenrolled-students", async (req) => {
  const u = req.user;
  if (!isSchoolLeadership(u) && !["school_registrar", "super_admin"].includes(u.role)) throw forbidden("Access denied");
  if (!u.institution_id) return [];
  const year = await db("academic_years")
    .where({ institution_id: u.institution_id, ...where("academic_years", { is_active: true }) })
    .orderBy("start_date", "desc")
    .first();
  if (!year) return [];
  const enrolled = db("enrollments")
    .where({ institution_id: u.institution_id, academic_year_id: year.id, status: "active" })
    .select("student_id");
  return db("users")
    .where({ institution_id: u.institution_id, role: "student", ...where("users", { is_active: true }) })
    .whereNotIn("id", enrolled)
    .orderBy("first_name")
    .select("id", "first_name", "last_name", "phone_number");
});

export default router;
