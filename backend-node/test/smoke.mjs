/**
 * End-to-end smoke test against a running server (any database):
 *   node test/smoke.mjs http://localhost:8000 [platform-owner-email] [platform-owner-password]
 * Creates its own institution and users with random phone numbers.
 */
const BASE = process.argv[2] || "http://localhost:8000";
const OWNER_EMAIL = process.argv[3];
const OWNER_PASSWORD = process.argv[4];

let passed = 0;
const failures = [];
const rnd = () => String(Math.floor(Math.random() * 9e6) + 1e6);
const phone = () => `+99890${rnd()}`;

async function call(method, path, { token, body, form, expect = [200, 201, 204] } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  const ok = [].concat(expect).includes(res.status);
  if (ok) passed += 1;
  else failures.push(`${method} ${path} → ${res.status} ${text.slice(0, 200)}`);
  return data;
}

const must = (cond, label) => {
  if (cond) passed += 1;
  else failures.push(`assertion failed: ${label}`);
};

// ── registration & sign-in ──
const ownerPhone = phone();
const reg = await call("POST", "/auth/register", {
  body: { full_name: "Smoke Owner", phone_number: ownerPhone, password: "secret123", role: "super_admin", institution_name: `Smoke Center ${rnd()}`, institution_type: "CENTER", branch_count: 2 },
});
must(reg?.access_token && reg?.user?.institution_id, "register returns token and institution");
await call("POST", "/auth/register", { body: { full_name: "X Y", phone_number: ownerPhone, password: "secret123", role: "super_admin", institution_name: "Dup" }, expect: 400 });
await call("POST", "/auth/register", { body: { full_name: "X Y", phone_number: "12", password: "secret123" }, expect: 400 });
const check = await call("POST", "/auth/register/check", { body: { phone_number: ownerPhone } });
must(check?.phone === "taken", "register/check reports taken phone");

const login = await call("POST", "/auth/login", { body: { login: ownerPhone.slice(4), password: "secret123" } });
const A = login?.access_token;
must(A, "login with 9-digit phone");
await call("POST", "/auth/login", { body: { login: ownerPhone, password: "wrong" }, expect: 401 });
const me = await call("GET", "/auth/me", { token: A });
must(me?.role === "super_admin", "/auth/me role");

// ── institution setup ──
const branches = await call("GET", "/branches", { token: A });
must(branches?.length === 2, "two branches created at sign-up");
await call("PUT", "/institutions/current", { token: A, body: { slogan: "Smoke", primary_color: "#123456" } });
const subject = await call("POST", "/subjects/", { token: A, body: { name: "English" } });
const teacher = await call("POST", "/admin/users", { token: A, body: { first_name: "Teach", last_name: "Er", phone_number: phone(), role: "teacher" } });
const student = await call("POST", "/admin/users", { token: A, body: { first_name: "Stu", last_name: "Dent", phone_number: phone(), role: "student", parent_phone_number: phone() } });
must(teacher?.access_code?.length === 12 && student?.access_code?.length === 12, "access codes issued");
await call("POST", "/admin/users", { token: A, body: { first_name: "Bad", phone_number: phone(), role: "platform_owner" }, expect: 403 });
const users = await call("GET", "/admin/users?role=student", { token: A });
must(users?.some((u) => u.id === student.id), "student listed");

const T = (await call("POST", "/auth/login-code", { body: { code: teacher.access_code } }))?.access_token;
const S = (await call("POST", "/auth/login-code", { body: { code: `${student.access_code.slice(0, 7)} ${student.access_code.slice(7)}` } }))?.access_token;
must(T && S, "teacher and student code login");

// ── groups, fees, payments ──
const group = await call("POST", "/admin/groups", { token: A, body: { name: "Smoke A1", subject_id: subject.id, teacher_id: teacher.id, level: "beginner", days_of_week: "Mon,Wed,Fri", start_time: "09:00", monthly_fee: 250000 } });
await call("POST", `/admin/groups/${group.id}/students`, { token: A, body: { student_id: student.id } });
const fees = await call("GET", `/admin/groups/${group.id}/fees`, { token: A });
must(fees?.length === 1 && fees[0].amount === 250000, "monthly fee created from group fee");
await call("POST", `/admin/monthly-fees/${fees[0].id}/pay`, { token: A, body: { amount: 250000, payment_method: "cash" } });
const payments = await call("GET", "/payments/", { token: A });
must(payments?.length === 1, "payment recorded");
const dash = await call("GET", "/admin/dashboard-stats", { token: A });
must(dash?.metrics?.total_revenue === 250000, "dashboard revenue");
await call("GET", "/staff/dashboard", { token: A });

// ── teaching ──
const today = new Date().toISOString().slice(0, 10);
await call("POST", "/teacher/attendance", { token: T, body: { group_id: group.id, date: today, records: [{ student_id: student.id, status: "present" }] } });
const day = await call("GET", `/teacher/groups/${group.id}/attendance?date_str=${today}`, { token: T });
must(day?.records?.[0]?.status === "present", "attendance saved");
await call("GET", "/teacher/dashboard", { token: T });
await call("GET", "/student/dashboard", { token: S });

const exam = await call("POST", "/exams", { token: T, body: { title: "Smoke exam", subject_id: subject.id, group_id: group.id, duration_minutes: 30 } });
const q1 = await call("POST", `/exams/${exam.id}/questions`, { token: T, body: { question_text: "2+2?", sequence_order: 1, correct_answer: "4", points: 5 } });
await call("PUT", `/exams/${exam.id}/publish`, { token: T });
const view = await call("GET", `/exams/${exam.id}`, { token: S });
must(view?.questions?.[0]?.correct_answer === null, "answer key hidden from student");
const sub = await call("POST", `/exams/${exam.id}/start-submission`, { token: S });
await call("POST", `/exams/${sub.id}/submit-answer`, { token: S, body: { question_id: q1.id, answer_text: "4" } });
const graded = await call("POST", `/exams/${sub.id}/submit`, { token: S });
must(graded?.status === "graded" && graded?.percentage === 100, "exam auto-graded");

const level = await call("POST", "/gradebook/levels", { token: T, body: { title: "L1", group_id: group.id } });
const gExam = await call("POST", `/gradebook/levels/${level.id}/exams`, { token: T, body: { title: "Quiz" } });
await call("POST", `/gradebook/exams/${gExam.id}/scores`, { token: T, body: { scores: [{ student_id: student.id, score: 90 }] } });

// ── engagement ──
const post = await call("POST", "/feed/posts", { token: T, body: { content: "Hello" } });
await call("POST", `/feed/posts/${post.id}/like`, { token: S });
const conv = await call("POST", "/messaging/conversations/private", { token: S, body: { participant_id: teacher.id } });
await call("POST", `/messaging/conversations/${conv.id}/messages`, { token: S, body: { content: "Salom" } });
const unread = await call("GET", "/messaging/unread-count", { token: T });
must(unread?.unread_count >= 1, "teacher has unread message");
const event = await call("POST", "/leaderboards/events", { token: T, body: { group_id: group.id, end_date: new Date(Date.now() + 7 * 864e5).toISOString() } });
await call("POST", `/leaderboards/events/${event.event.id}/rate`, { token: T, body: { student_id: student.id, points: 15, reason: "Homework" } });
await call("POST", `/leaderboards/events/${event.event.id}/end`, { token: T });
await call("GET", "/gamification/stats", { token: S });

// ── isolation ──
const other = await call("POST", "/auth/register", {
  body: { full_name: "Other Owner", phone_number: phone(), password: "secret123", role: "super_admin", institution_name: `Other ${rnd()}`, institution_type: "SCHOOL" },
});
const O = other?.access_token;
await call("GET", `/admin/groups/${group.id}`, { token: O, expect: 404 });
await call("GET", `/admin/users/${student.id}`, { token: O, expect: 403 });
const grades = await call("GET", "/grade-levels/", { token: O });
must(grades?.length === 11 && grades[0].name === "1-sinf", "school seeded with grades 1-11");
await call("GET", "/platform/dashboard", { token: A, expect: 403 });

// ── platform owner ──
if (OWNER_EMAIL) {
  const P = (await call("POST", "/auth/login", { body: { login: OWNER_EMAIL, password: OWNER_PASSWORD } }))?.access_token;
  const stats = await call("GET", "/platform/dashboard", { token: P });
  must(stats?.stats?.total_institutions >= 2, "platform sees institutions");
  await call("GET", "/platform/institutions", { token: P });
  await call("GET", "/billing/subscriptions", { token: P });
  await call("POST", `/billing/institutions/${me.institution_id}/subscribe`, { token: P, body: { plan: "small", monthly_price: 39, contact_phone: ownerPhone } });
  const mine = await call("GET", "/billing/my-subscription", { token: A });
  must(mine?.reja === "small", "subscription visible to institution");
}

// ── account deletion ──
await call("DELETE", `/admin/users/${student.id}`, { token: A });
await call("GET", `/admin/users/${student.id}`, { token: A, expect: 404 });

console.log(`${passed} checks passed, ${failures.length} failed`);
for (const f of failures) console.log("  FAIL", f);
process.exit(failures.length ? 1 : 0);
