/** /gamification — XP, levels, achievements, institution leaderboard. */
import { createRouter } from "../lib/router.js";
import { db, hydrateAll, insertMany, update } from "../db/index.js";
import { forbidden, validationError } from "../lib/errors.js";
import { optInt } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";

const router = createRouter();
router.use(requireUser);

const XP_PER_LEVEL = 1000;
const ADMIN_ROLES = ["admin", "super_admin", "platform_owner"];

/** XP is awarded by the system itself; these endpoints are for admins (or local dev with the guard disabled). */
function requireAdminForSensitive(user) {
  if (["true", "1", "yes"].includes(String(process.env.DISABLE_GAMIFICATION_GUARDS || "").toLowerCase())) return;
  if (!ADMIN_ROLES.includes(user.role)) {
    throw forbidden("award-xp and seed-achievements are restricted to admin roles. XP should be awarded internally by the system.");
  }
}

router.get("/stats", async (req) => {
  const u = req.user;
  const xp = u.xp || 0;
  const currentLevelXp = xp % XP_PER_LEVEL;
  const earned = Number((await db("user_achievements").where("user_id", u.id).count({ c: "*" }).first())?.c || 0);
  const total = Number((await db("achievements").count({ c: "*" }).first())?.c || 0);
  let higher = db("users").where("role", "student").where("xp", ">", xp);
  higher = u.institution_id ? higher.where("institution_id", u.institution_id) : higher.whereNull("institution_id");
  const rank = Number((await higher.count({ c: "*" }).first())?.c || 0) + 1;
  return {
    xp,
    level: u.level || 1,
    streak_days: u.streak_days || 0,
    achievements_earned: earned,
    total_achievements: total,
    level_progress: Math.trunc((currentLevelXp / XP_PER_LEVEL) * 100),
    current_level_xp: currentLevelXp,
    next_level_xp: XP_PER_LEVEL,
    rank,
  };
});

router.get("/achievements", async (req) => {
  const all = hydrateAll("achievements", await db("achievements").orderBy("id"));
  const earned = new Set((await db("user_achievements").where("user_id", req.user.id).select("achievement_id")).map((r) => r.achievement_id));
  return all.map((a) => ({
    id: a.id,
    name: a.name,
    description: a.description,
    icon: a.icon,
    xp_reward: a.xp_reward,
    requirement_type: a.requirement_type,
    requirement_value: a.requirement_value,
    earned: earned.has(a.id),
    progress: earned.has(a.id) ? a.requirement_value : 0,
  }));
});

router.post("/award-xp", async (req) => {
  requireAdminForSensitive(req.user);
  const amount = optInt(req.query.amount ?? req.body?.amount);
  const activity = req.query.activity_type ?? req.body?.activity_type;
  if (amount == null || !activity) {
    const err = validationError([[amount == null ? "amount" : "activity_type", "Field required", "missing"]]);
    err.detail[0].loc[0] = "query";
    throw err;
  }
  const xp = (req.user.xp || 0) + amount;
  const level = Math.max(req.user.level || 1, Math.floor(xp / XP_PER_LEVEL) + 1);
  await update("users", { id: req.user.id }, { xp, level, last_activity_date: new Date() });
  return { message: `Awarded ${amount} XP for '${activity}'`, new_total: xp, level };
});

router.post("/seed-achievements", async (req) => {
  requireAdminForSensitive(req.user);
  const count = Number((await db("achievements").count({ c: "*" }).first())?.c || 0);
  if (count > 0) return { message: "Achievements already seeded" };
  const defaults = [
    { name: "First Steps", description: "Complete your first lesson", icon: "RocketOutlined", xp_reward: 100, requirement_type: "lessons", requirement_value: 1 },
    { name: "Week Warrior", description: "Maintain a 7-day streak", icon: "FireOutlined", xp_reward: 500, requirement_type: "streak", requirement_value: 7 },
    { name: "Knowledge Seeker", description: "Earn 1000 XP", icon: "StarOutlined", xp_reward: 200, requirement_type: "xp", requirement_value: 1000 },
    { name: "Rising Star", description: "Reach Level 5", icon: "TrophyOutlined", xp_reward: 1000, requirement_type: "level", requirement_value: 5 },
  ];
  await insertMany("achievements", defaults);
  return { message: `Seeded ${defaults.length} achievements` };
});

router.get("/leaderboard", async (req) => {
  const limit = Math.min(optInt(req.query.limit) ?? 10, 100);
  let q = db("users").where("role", "student");
  q = req.user.institution_id ? q.where("institution_id", req.user.institution_id) : q.whereNull("institution_id");
  const top = await q.orderBy("xp", "desc").limit(limit).select("id", "first_name", "last_name", "xp", "level", "avatar");
  return {
    leaderboard: top.map((s, i) => ({ id: s.id, rank: i + 1, first_name: s.first_name, last_name: s.last_name, xp: s.xp || 0, level: s.level || 1, avatar: s.avatar ?? null })),
  };
});

export default router;
