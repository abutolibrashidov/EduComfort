/** /leaderboards — per-group rating events: points, rankings, winners and certificates. */
import { createRouter } from "../lib/router.js";
import { db, findById, hydrate, hydrateAll, insert, update, where, transaction } from "../db/index.js";
import { HttpError, badRequest, forbidden, notFound } from "../lib/errors.js";
import { intParam, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner, isAdminOrHigher, isTeacher } from "../lib/permissions.js";
import { generateCertificate, newVerifyCode } from "../services/certificate.js";

const router = createRouter();
router.use(requireUser);

const ACTIVE = () => where("leaderboard_events", { is_active: true }).is_active;
const EVENT_FIELDS = ["id", "teacher_id", "group_id", "start_date", "end_date", "is_active"];
const eventOut = (e) => Object.fromEntries(EVENT_FIELDS.map((f) => [f, e[f] ?? null]));

/** The event's teacher, or an admin of the group's institution. */
async function ensureCanManage(event, user) {
  if (isPlatformOwner(user) || event.teacher_id === user.id) return;
  const group = await findById("groups", event.group_id);
  if (isAdminOrHigher(user) && group?.institution_id != null && group.institution_id === user.institution_id) return;
  throw forbidden("Siz bu amalni bajara olmaysiz.");
}

router.post("/events", async (req) => {
  const u = req.user;
  if (!["teacher", "school_teacher", "admin", "super_admin"].includes(u.role)) throw forbidden("Siz bu amalni bajara olmaysiz.");
  const d = validateBody(req.body, { group_id: "int", end_date: "string" });
  const group = await findById("groups", Number(d.group_id));
  if (!group) throw notFound("Guruh topilmadi.");
  if (isTeacher(u)) {
    if (group.teacher_id !== u.id) throw forbidden("Siz bu guruhning o'qituvchisi emassiz.");
  } else if (!u.institution_id || group.institution_id !== u.institution_id) {
    throw forbidden("Bu guruh boshqa muassasaga tegishli.");
  }
  // One active event per group
  const event = await transaction(async (trx) => {
    await trx("leaderboard_events").where({ group_id: group.id, is_active: ACTIVE() }).update(where("leaderboard_events", { is_active: false }));
    return insert("leaderboard_events", { teacher_id: u.id, group_id: group.id, end_date: new Date(d.end_date), is_active: true }, trx);
  });
  return { message: "Reyting taxtasi muvaffaqiyatli yaratildi", event: eventOut(event) };
});

router.get("/events/active/:groupId", async (req) => {
  const groupId = intParam(req.params.groupId, "group_id");
  const row = await db("leaderboard_events").where({ group_id: groupId, is_active: ACTIVE() }).orderBy("id", "desc").first();
  if (!row) return { event: null, rankings: [] };
  const event = hydrate("leaderboard_events", row);
  const group = await findById("groups", groupId);
  if (!group || (!isPlatformOwner(req.user) && group.institution_id !== req.user.institution_id)) throw forbidden("Bu guruhga ruxsatingiz yo'q.");

  const rows = await db("users as u")
    .join("group_students as gs", "gs.student_id", "u.id")
    .leftJoin("student_rating_logs as l", (j) => j.on("l.student_id", "=", "u.id").andOn("l.event_id", "=", db.raw("?", [event.id])))
    .where("gs.group_id", groupId)
    .where("u.role", "student")
    .groupBy("u.id", "u.first_name", "u.last_name", "u.avatar")
    .select("u.id as student_id", "u.first_name", "u.last_name", "u.avatar", db.raw("coalesce(sum(l.points), 0) as total_points"))
    .orderBy("total_points", "desc");
  return {
    event: eventOut(event),
    rankings: rows.map((r, i) => ({ student_id: r.student_id, first_name: r.first_name, last_name: r.last_name, avatar: r.avatar ?? null, total_points: Number(r.total_points), rank: i + 1 })),
  };
});

router.post("/events/:eventId/rate", async (req) => {
  const event = await findById("leaderboard_events", intParam(req.params.eventId, "event_id"));
  if (!event || !event.is_active) throw badRequest("Aktiv reyting taxtasi topilmadi.");
  await ensureCanManage(event, req.user);
  const d = validateBody(req.body, { student_id: "int", points: "int", reason: "string" });
  const points = Number(d.points);
  if (points < -100 || points > 100) throw badRequest("Ball -100 dan 100 gacha bo'lishi kerak.");
  const group = await findById("groups", event.group_id);
  const student = await findById("users", Number(d.student_id));
  if (!student || student.institution_id !== group?.institution_id) throw forbidden("Bu o'quvchi boshqa muassasaga tegishli.");
  await transaction(async (trx) => {
    await insert("student_rating_logs", { teacher_id: req.user.id, student_id: student.id, event_id: event.id, points, reason: d.reason.slice(0, 50) }, trx);
    await update("users", { id: student.id }, { xp: Math.max(0, (student.xp || 0) + points) }, trx);
  });
  return { message: "Ball muvaffaqiyatli qo'shildi" };
});

/** Close the event and award the top 3 with certificates. */
router.post("/events/:eventId/end", async (req) => {
  const event = await findById("leaderboard_events", intParam(req.params.eventId, "event_id"));
  if (!event || !event.is_active) throw badRequest("Event allaqachon tugatilgan yoki topilmadi.");
  await ensureCanManage(event, req.user);
  await update("leaderboard_events", { id: event.id }, { is_active: false });

  const group = await findById("groups", event.group_id);
  const top = await db("student_rating_logs as l")
    .join("users as u", "u.id", "l.student_id")
    .where("l.event_id", event.id)
    .groupBy("l.student_id", "u.first_name", "u.last_name")
    .select("l.student_id", "u.first_name", "u.last_name", db.raw("sum(l.points) as total_points"))
    .orderBy("total_points", "desc")
    .limit(3);
  let i = 0;
  for (const row of top) {
    i += 1;
    const verifyCode = newVerifyCode();
    const certificateUrl = await generateCertificate({
      studentName: `${row.first_name} ${row.last_name || ""}`.trim() || "O'quvchi",
      rank: i,
      groupName: group?.name || "Guruh",
      totalPoints: Number(row.total_points),
      verifyCode,
    });
    await insert("leaderboard_winners", { student_id: row.student_id, event_id: event.id, rank: i, total_points: Number(row.total_points), certificate_url: certificateUrl, verify_code: verifyCode });
  }
  return { message: "Reyting taxtasi tugatildi, g'oliblar aniqlandi.", winners: top.length };
});

router.get("/students/:studentId/history", async (req) => {
  const studentId = intParam(req.params.studentId, "student_id");
  if (req.user.id !== studentId) {
    if (!(isTeacher(req.user) || isAdminOrHigher(req.user) || isPlatformOwner(req.user))) throw forbidden("Ruxsat etilmagan.");
    const student = await findById("users", studentId);
    if (!student || (!isPlatformOwner(req.user) && student.institution_id !== req.user.institution_id)) throw forbidden("Ruxsat etilmagan.");
  }
  const rows = await db("leaderboard_winners as w")
    .join("leaderboard_events as e", "e.id", "w.event_id")
    .leftJoin("groups as g", "g.id", "e.group_id")
    .leftJoin("users as t", "t.id", "e.teacher_id")
    .where("w.student_id", studentId)
    .orderBy("w.created_at", "desc")
    .select("w.*", "e.start_date", "e.end_date", "g.name as group_name", "t.first_name as t_first", "t.last_name as t_last");
  const wins = hydrateAll("leaderboard_winners", rows).map((w) => ({ ...w, ...hydrate("leaderboard_events", { start_date: w.start_date, end_date: w.end_date }) }));
  return {
    history: wins.map((w) => ({
      event_id: w.event_id,
      start_date: w.start_date,
      end_date: w.end_date,
      rank: w.rank,
      total_points: w.total_points,
      certificate_url: w.certificate_url,
      prize_awarded: Boolean(w.prize_awarded),
      group_name: w.group_name ?? null,
      teacher_name: w.t_first != null ? `${w.t_first} ${w.t_last}` : null,
    })),
  };
});

router.post("/winners/:winnerId/prize", async (req) => {
  const winner = await findById("leaderboard_winners", intParam(req.params.winnerId, "winner_id"));
  if (!winner) throw notFound("G'olib topilmadi.");
  const event = await findById("leaderboard_events", winner.event_id);
  if (!event) throw new HttpError(404, "Event topilmadi.");
  await ensureCanManage(event, req.user);
  await update("leaderboard_winners", { id: winner.id }, { prize_awarded: true });
  return { message: "Sovrin berilganligi qayd etildi." };
});

export default router;
