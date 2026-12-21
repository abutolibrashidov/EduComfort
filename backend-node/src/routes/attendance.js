/** /attendance — group attendance, always scoped to the caller's institution. */
import { createRouter, status } from "../lib/router.js";
import { db, findById, findOne, hydrateAll, insert, insertMany, update, remove, enumValue } from "../db/index.js";
import { HttpError, forbidden, notFound, validationError } from "../lib/errors.js";
import { requireViewableUser } from "../lib/permissions.js";
import { intParam, optInt, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { notifyAttendance } from "../services/parentNotify.js";

const router = createRouter();
router.use(requireUser);

const STATUSES = ["present", "absent", "late", "excused"];
const VIEW_ROLES = ["super_admin", "admin", "teacher", "school_teacher", "staff", "platform_owner", "school_owner", "school_principal", "institution_admin"];
const MARK_ROLES = ["super_admin", "admin", "teacher", "school_teacher", "platform_owner", "school_owner", "school_principal", "institution_admin"];
const ADMIN_ROLES = ["super_admin", "admin", "platform_owner", "school_owner", "school_principal", "institution_admin"];

const allow = (user, roles) => {
  if (!roles.includes(user.role)) throw forbidden("Access denied");
};

function parseStatus(value, field = "status") {
  if (value == null) return "present";
  const s = String(value).toLowerCase();
  if (!STATUSES.includes(s)) throw validationError([[field, `Input should be ${STATUSES.map((x) => `'${x}'`).join(", ")}`, "enum"]]);
  return s;
}

const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.slice(0, 10));

async function groupInInstitution(groupId, institutionId) {
  const group = await findById("groups", groupId);
  if (!group) throw notFound("Group not found");
  if (group.institution_id !== institutionId) throw forbidden("Cross-institution operation blocked");
  return group;
}

function recordsQuery(institutionId) {
  return db("attendance as a")
    .join("groups as g", "g.id", "a.group_id")
    .leftJoin("users as u", "u.id", "a.student_id")
    .where("g.institution_id", institutionId)
    .select("a.*", "g.name as group_name", db.raw("u.first_name || ' ' || coalesce(u.last_name, '') as student_name"));
}

const serialize = (rows) =>
  hydrateAll("attendance", rows).map((r) => ({
    id: r.id,
    student_id: r.student_id,
    group_id: r.group_id,
    date: r.date,
    status: r.status,
    remarks: r.remarks ?? null,
    created_at: r.created_at ?? null,
    student_name: r.student_name?.trim() || "Unknown",
    group_name: r.group_name || "Unknown",
  }));

function applyFilters(q, query, { studentId } = {}) {
  const groupId = optInt(query.group_id);
  if (groupId) q = q.where("a.group_id", groupId);
  const sid = studentId ?? optInt(query.student_id);
  if (sid) q = q.where("a.student_id", sid);
  if (isDate(query.date_from)) q = q.where("a.date", ">=", query.date_from.slice(0, 10));
  if (isDate(query.date_to)) q = q.where("a.date", "<=", query.date_to.slice(0, 10));
  if (query.status) q = q.where("a.status", enumValue("attendance", "status", parseStatus(query.status)));
  return q.orderBy("a.date", "desc");
}

router.get("", async (req) => {
  allow(req.user, VIEW_ROLES);
  return serialize(await applyFilters(recordsQuery(req.user.institution_id), req.query));
});

router.post("", async (req, res) => {
  allow(req.user, MARK_ROLES);
  const d = validateBody(req.body, { student_id: "int", group_id: "int", date: "string", remarks: "string?" });
  if (!isDate(d.date)) throw validationError([["date", "Input should be a valid date", "date_parsing"]]);
  await groupInInstitution(Number(d.group_id), req.user.institution_id);
  const date = d.date.slice(0, 10);
  if (await findOne("attendance", { student_id: Number(d.student_id), group_id: Number(d.group_id), date })) {
    throw new HttpError(409, "Attendance already recorded for this student on this date in this group.");
  }
  const rec = await insert("attendance", {
    student_id: Number(d.student_id), group_id: Number(d.group_id), date, status: parseStatus(req.body.status), remarks: d.remarks ?? null,
  });
  notifyAttendance([{ studentId: rec.student_id, groupId: rec.group_id, date, status: rec.status }]);
  return status(res, 201, serialize(await recordsQuery(req.user.institution_id).where("a.id", rec.id))[0]);
});

/** Attendance for a whole group in one request; students already marked that day are skipped. */
router.post("/bulk", async (req, res) => {
  allow(req.user, MARK_ROLES);
  const d = validateBody(req.body, { group_id: "int", date: "string", records: "array" });
  if (!isDate(d.date)) throw validationError([["date", "Input should be a valid date", "date_parsing"]]);
  const groupId = Number(d.group_id);
  await groupInInstitution(groupId, req.user.institution_id);
  const date = d.date.slice(0, 10);

  const existing = new Set((await db("attendance").where({ group_id: groupId, date }).select("student_id")).map((r) => r.student_id));
  const rows = [];
  for (const [i, entry] of d.records.entries()) {
    const studentId = optInt(entry?.student_id);
    if (studentId == null) throw validationError([[["records", i, "student_id"], "Field required", "missing"]]);
    if (existing.has(studentId)) continue;
    existing.add(studentId);
    rows.push({ student_id: studentId, group_id: groupId, date, status: parseStatus(entry.status), remarks: entry.remarks ?? null });
  }
  await insertMany("attendance", rows);
  notifyAttendance(rows.map((r) => ({ studentId: r.student_id, groupId: r.group_id, date: r.date, status: r.status })));
  return status(res, 201, { message: `${rows.length} attendance records saved.`, count: rows.length });
});

router.get("/summary/:studentId", async (req) => {
  const studentId = intParam(req.params.studentId, "student_id");
  await requireViewableUser(req.user, studentId);
  let q = db("attendance as a").join("groups as g", "g.id", "a.group_id").where({ "a.student_id": studentId, "g.institution_id": req.user.institution_id });
  const groupId = optInt(req.query.group_id);
  if (groupId) q = q.where("a.group_id", groupId);
  const records = hydrateAll("attendance", await q.select("a.status"));
  const counts = { present: 0, absent: 0, late: 0, excused: 0 };
  for (const r of records) if (counts[r.status] !== undefined) counts[r.status] += 1;
  const total = records.length;
  const student = await findById("users", studentId);
  return {
    student_id: studentId,
    student_name: student ? `${student.first_name} ${student.last_name}` : "Unknown",
    total,
    ...counts,
    attendance_rate: total ? Math.round((counts.present / total) * 1000) / 10 : 0,
  };
});

router.get("/my", async (req) => {
  return serialize(await applyFilters(recordsQuery(req.user.institution_id), { ...req.query, status: undefined }, { studentId: req.user.id }));
});

router.patch("/:attendanceId", async (req) => {
  allow(req.user, MARK_ROLES);
  const rec = await findById("attendance", intParam(req.params.attendanceId, "attendance_id"));
  if (!rec) throw notFound("Attendance record not found");
  await groupInInstitution(rec.group_id, req.user.institution_id);
  const patch = {};
  if (req.body?.status != null) patch.status = parseStatus(req.body.status);
  if (req.body?.remarks !== undefined) patch.remarks = req.body.remarks;
  await update("attendance", { id: rec.id }, patch);
  if (patch.status && patch.status !== rec.status) notifyAttendance([{ studentId: rec.student_id, groupId: rec.group_id, date: String(rec.date).slice(0, 10), status: patch.status }]);
  return serialize(await recordsQuery(req.user.institution_id).where("a.id", rec.id))[0];
});

router.delete("/:attendanceId", async (req, res) => {
  allow(req.user, ADMIN_ROLES);
  const rec = await findById("attendance", intParam(req.params.attendanceId, "attendance_id"));
  if (!rec) throw notFound("Attendance record not found");
  const group = await findById("groups", rec.group_id);
  if (group && group.institution_id !== req.user.institution_id) throw forbidden("Cross-institution operation blocked");
  await remove("attendance", { id: rec.id });
  res.status(204).end();
});

export default router;
