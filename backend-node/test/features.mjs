/**
 * End-to-end check of teacher subjects, student↔teacher links through groups, chat contacts and AI:
 *   node test/features.mjs http://localhost:8000
 * Registers its own institution with random phone numbers. AI calls are checked only when /ai/status says enabled.
 */
const BASE = process.argv[2] || "http://localhost:8000";

let passed = 0;
const failures = [];
const rnd = () => String(Math.floor(Math.random() * 9e6) + 1e6);
const phone = () => `+99890${rnd()}`;

async function call(method, path, { token, body, expect = [200, 201, 204] } = {}) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if ([].concat(expect).includes(res.status)) passed += 1;
  else failures.push(`${method} ${path} → ${res.status} ${text.slice(0, 200)}`);
  return data;
}
const must = (cond, label) => {
  if (cond) passed += 1;
  else failures.push(`assertion failed: ${label}`);
};

// Learning center with an owner
const ownerPhone = phone();
const reg = await call("POST", "/auth/register", {
  body: { full_name: "Feature Owner", phone_number: ownerPhone, password: "secret123", role: "super_admin", institution_name: `Feature ${rnd()}`, institution_type: "CENTER" },
});
const A = reg?.access_token;
must(A, "owner registered");

// Unauthenticated access is refused
await call("GET", "/admin/users", { expect: 401 });
await call("GET", "/auth/me", { expect: 401 });
await call("GET", "/auth/me", { token: "not-a-token", expect: 401 });

// Subjects and a teacher who teaches two of them
const math = await call("POST", "/subjects/", { token: A, body: { name: "Matematika" } });
const eng = await call("POST", "/subjects/", { token: A, body: { name: "Ingliz tili" } });
const teacher = await call("POST", "/admin/users", { token: A, body: { first_name: "Ustoz", last_name: "Test", phone_number: phone(), role: "teacher", subject_ids: [math.id, eng.id] } });
must(teacher?.subjects?.length === 2, "teacher created with 2 subjects");
const t2 = await call("PUT", `/admin/users/${teacher.id}`, { token: A, body: { subject_ids: [math.id] } });
must(t2?.subjects?.length === 1 && t2.subjects[0].name === "Matematika", "teacher subjects replaced");
await call("PUT", `/admin/users/${teacher.id}`, { token: A, body: { subject_ids: [999999] }, expect: 400 });

// A group led by the teacher, and a student enrolled into it on creation
const group = await call("POST", "/admin/groups", { token: A, body: { name: "Matematika 7", subject_id: math.id, teacher_id: teacher.id, monthly_fee: 300000 } });
const student = await call("POST", "/admin/users", { token: A, body: { first_name: "Oquvchi", last_name: "Test", phone_number: phone(), role: "student", group_ids: [group.id] } });
const sg = student?.student_groups?.[0];
must(sg?.id === group.id && sg?.teacher?.id === teacher.id && sg?.subject?.name === "Matematika", "student linked to teacher through group");
const fees = await call("GET", `/admin/monthly-fees?student_id=${student.id}`, { token: A, expect: [200, 404] });
must(fees !== undefined, "monthly fees endpoint answers");

// A failed group link rolls the new student back, so the same phone can be retried
const retryPhone = phone();
await call("POST", "/admin/users", { token: A, body: { first_name: "Qayta", phone_number: retryPhone, role: "student", group_ids: [999999] }, expect: 404 });
const retried = await call("POST", "/admin/users", { token: A, body: { first_name: "Qayta", phone_number: retryPhone, role: "student" } });
must(retried?.id, "phone is free again after a rolled-back create");

// One request lists several roles
const staffList = await call("GET", "/admin/users?role=teacher,school_teacher", { token: A });
must(staffList?.length && staffList.every((u) => ["teacher", "school_teacher"].includes(u.role)), "comma-separated role filter");
await call("GET", "/admin/users?role=teacher,wizard", { token: A, expect: 400 });

const tRead = await call("GET", `/admin/users/${teacher.id}`, { token: A });
must(tRead?.teaching_groups?.some((g) => g.id === group.id && g.current_students === 1), "teacher sees the group with 1 student");

// Moving the student out of the group via the user form
const s2 = await call("PUT", `/admin/users/${student.id}`, { token: A, body: { group_ids: [] } });
must(s2?.student_groups?.length === 0, "student removed from group");
await call("PUT", `/admin/users/${student.id}`, { token: A, body: { group_ids: [group.id] } });

// Teacher and student sign in with their codes and see each other as chat contacts
const T = (await call("POST", "/auth/login-code", { body: { code: teacher.access_code } }))?.access_token;
const S = (await call("POST", "/auth/login-code", { body: { code: student.access_code } }))?.access_token;
must(T && S, "code logins");
const tContacts = await call("GET", "/messaging/contacts", { token: T });
must(tContacts?.some((c) => c.id === student.id && c.groups.includes("Matematika 7")), "teacher's contacts include the student");
const sContacts = await call("GET", "/messaging/contacts", { token: S });
must(sContacts?.some((c) => c.id === teacher.id), "student's contacts include the teacher");
const searched = await call("GET", "/messaging/contacts?q=Oquv", { token: T });
must(searched?.length === 1, "contact search by name");
const aContacts = await call("GET", "/messaging/contacts", { token: A });
must(aContacts?.length >= 2, "admin sees institution contacts");

const conv = await call("POST", "/messaging/conversations/private", { token: S, body: { participant_id: teacher.id } });
await call("POST", `/messaging/conversations/${conv.id}/messages`, { token: S, body: { content: "Salom ustoz" } });
const tConvs = await call("GET", "/messaging/conversations", { token: T });
must(tConvs?.some((c) => c.id === conv.id && c.display_name === "Oquvchi Test"), "teacher sees the chat with a clean name");

// AI generator → "Send to group": exam + questions + publish, as the teacher
const tGroups = await call("GET", "/teacher/groups", { token: T });
must(tGroups?.[0]?.subject_id === math.id, "teacher groups expose subject_id");
const tSubjects = await call("GET", "/subjects/", { token: T });
must(tSubjects?.some((x) => x.id === math.id), "teacher can list subjects");
const exam = await call("POST", "/exams", { token: T, body: { title: "AI test", subject_id: math.id, group_id: group.id, total_points: 2, passing_score: 50, auto_grade: true, show_answers: false } });
await call("POST", `/exams/${exam?.id}/questions`, { token: T, body: { question_text: "2+2?", sequence_order: 1, points: 1, question_type: "multiple_choice", option_a: "3", option_b: "4", option_c: "5", option_d: "6", correct_answer: "B", requires_teacher_grading: false } });
await call("POST", `/exams/${exam?.id}/questions`, { token: T, body: { question_text: "Poytaxt?", sequence_order: 2, points: 1, question_type: "short_answer", correct_answer: "Toshkent" } });
await call("PUT", `/exams/${exam?.id}/publish`, { token: T });
const sExams = await call("GET", "/exams", { token: S });
must(JSON.stringify(sExams || "").includes("AI test"), "student sees the published exam");

// Subjects: Uzbek name required, English optional
const uzOnly = await call("POST", "/subjects/", { token: A, body: { name_uz: "Kimyo", code: "CHEM" } });
must(uzOnly?.name === "Kimyo" && uzOnly?.name_uz === "Kimyo", "subject with only an Uzbek name");
await call("POST", "/subjects/", { token: A, body: { code: "X" }, expect: 422 });

// Teacher dashboard shows no invented numbers
const tDash = await call("GET", "/teacher/dashboard", { token: T });
must(tDash?.progress_snapshot?.average_completion === null && tDash?.quick_notes?.length === 0, "no hard-coded teacher stats");

// Student sees timetable lessons; admin counts every group
const sDash = await call("GET", "/student/dashboard", { token: S });
must(Array.isArray(sDash?.upcoming_lessons), "student upcoming lessons list");
const aStats = await call("GET", "/admin/dashboard-stats", { token: A });
must(aStats?.metrics?.total_groups >= 1, "admin counts upcoming groups too");

// Impersonation: owner opens the teacher's panel with the teacher's own token
const imp = await call("POST", `/auth/impersonate/${teacher.id}`, { token: A });
const meAs = await call("GET", "/auth/me", { token: imp?.access_token });
must(meAs?.id === teacher.id && meAs?.first_name === "Ustoz", "impersonation token belongs to the teacher");
await call("POST", `/auth/impersonate/${teacher.id}`, { token: T, expect: 403 });

// Students may not manage users
await call("GET", "/admin/users", { token: S, expect: 403 });
await call("PUT", `/admin/users/${teacher.id}`, { token: S, body: { subject_ids: [] }, expect: 403 });

// AI
const ai = await call("GET", "/ai/status", { token: S });
await call("POST", "/ai/tutor", { token: S, body: { messages: [] }, expect: 422 });
await call("POST", "/ai/assistant", { token: S, body: { messages: [{ role: "user", text: "test" }] }, expect: 403 });
if (ai?.enabled) {
  const tutor = await call("POST", "/ai/tutor", { token: S, body: { messages: [{ role: "user", text: "2+2?" }], language: "uz" }, expect: [200, 503] });
  must(tutor?.reply || tutor?.detail, "tutor answers (or says busy)");
  const assistant = await call("POST", "/ai/assistant", { token: T, body: { messages: [{ role: "user", text: "1 ta oson test" }], language: "uz" }, expect: [200, 503] });
  must(assistant?.reply || assistant?.detail, "assistant answers (or says busy)");
} else {
  console.log("(AI not configured on this server: tutor/assistant replies skipped)");
}

console.log(`${passed} checks passed, ${failures.length} failed`);
if (failures.length) {
  console.log(failures.join("\n"));
  process.exit(1);
}
