"""End-to-end flows a learning center runs every day, checked through the same
endpoints the frontend calls, plus tenant isolation between two centers."""
from datetime import date

from conftest import auth, create_user, register_center


def make_group(client, center, name="Ingliz tili A1"):
    owner, teacher = center["owner"], center["teacher"]
    r = client.post("/admin/groups", json={"name": name, "teacher_id": teacher["user"]["id"]}, headers=auth(owner["token"]))
    assert r.status_code in (200, 201), r.text
    return r.json()


def add_student(client, center, group_id):
    r = client.post(f"/admin/groups/{group_id}/students", json={"student_id": center["student"]["user"]["id"]},
                    headers=auth(center["owner"]["token"]))
    assert r.status_code in (200, 201), r.text


def test_group_with_teacher_and_student(client, center):
    group = make_group(client, center)
    add_student(client, center, group["id"])

    roster = client.get(f"/admin/groups/{group['id']}/students", headers=auth(center["owner"]["token"]))
    assert roster.status_code == 200, roster.text
    assert center["student"]["user"]["id"] in [s.get("id", s.get("student_id")) for s in roster.json()]

    listed = client.get("/admin/groups/", headers=auth(center["owner"]["token"]))
    assert listed.status_code == 200
    body = listed.json()
    items = body if isinstance(body, list) else body.get("items", body.get("groups", []))
    assert group["id"] in [g["id"] for g in items]

    mine = client.get("/teacher/groups", headers=auth(center["teacher"]["token"]))
    assert mine.status_code == 200, mine.text
    assert group["id"] in [g["id"] for g in mine.json()]


def test_pages_work_for_a_group_without_subject(client, center):
    # The admin form leaves the subject optional; every page listing groups must cope with that
    group = make_group(client, center, "Fansiz guruh")
    add_student(client, center, group["id"])
    for role, paths in (
        ("teacher", ["/teacher/groups", "/teacher/dashboard", "/teacher/courses", "/messaging/conversations"]),
        ("student", ["/student/courses", "/student/dashboard", "/student/teachers", "/messaging/conversations"]),
    ):
        for path in paths:
            r = client.get(path, headers=auth(center[role]["token"]))
            assert r.status_code == 200, (role, path, r.text[:300])


def test_teacher_marks_attendance_and_student_sees_it(client, center):
    group = make_group(client, center, "Matematika")
    add_student(client, center, group["id"])
    today = date.today().isoformat()
    student_id = center["student"]["user"]["id"]

    r = client.post("/teacher/attendance", headers=auth(center["teacher"]["token"]), json={
        "group_id": group["id"], "date": today, "records": [{"student_id": student_id, "status": "present"}],
    })
    assert r.status_code == 200, r.text

    # Re-saving the same day updates instead of duplicating
    r = client.post("/teacher/attendance", headers=auth(center["teacher"]["token"]), json={
        "group_id": group["id"], "date": today, "records": [{"student_id": student_id, "status": "late"}],
    })
    assert r.status_code == 200, r.text

    hist = client.get("/student/attendance/history", headers=auth(center["student"]["token"]))
    assert hist.status_code == 200, hist.text
    data = hist.json()
    assert data["dates"] == [today]
    assert data["groups"][0]["attendance"][today] == "late"


def test_teacher_cannot_mark_attendance_for_someone_elses_group(client, center):
    group = make_group(client, center, "Fizika")
    other_teacher = create_user(client, center["owner"]["token"], "teacher")
    r = client.post("/teacher/attendance", headers=auth(other_teacher["token"]), json={
        "group_id": group["id"], "date": date.today().isoformat(),
        "records": [{"student_id": center["student"]["user"]["id"], "status": "present"}],
    })
    assert r.status_code == 403


def test_payment_is_recorded_and_visible_to_the_student(client, center):
    student_id = center["student"]["user"]["id"]
    r = client.post("/payments/", headers=auth(center["owner"]["token"]), json={
        "student_id": student_id, "amount": 450000, "payment_method": "cash",
        "payment_date": date.today().isoformat(), "description": "Noyabr",
    })
    assert r.status_code in (200, 201), r.text

    mine = client.get("/student/payments", headers=auth(center["student"]["token"]))
    assert mine.status_code == 200, mine.text
    assert [p["amount"] for p in mine.json()] == [450000]


def test_student_cannot_use_admin_endpoints(client, center):
    h = auth(center["student"]["token"])
    r = client.post("/admin/users/", headers=h, json={"first_name": "X", "phone_number": "+998931112233", "role": "teacher"})
    assert r.status_code == 403
    r = client.post("/admin/groups", headers=h, json={"name": "Hack"})
    assert r.status_code == 403


def test_centers_cannot_see_each_others_data(client, center):
    group = make_group(client, center, "Maxfiy guruh")
    client.post("/payments/", headers=auth(center["owner"]["token"]), json={
        "student_id": center["student"]["user"]["id"], "amount": 1000, "payment_method": "cash",
        "payment_date": date.today().isoformat(),
    })
    other = register_center(client)
    h = auth(other["token"])

    users = client.get("/admin/users/", headers=h).json()
    users = users if isinstance(users, list) else users.get("items", users.get("users", []))
    assert center["student"]["user"]["id"] not in [u["id"] for u in users]

    groups = client.get("/admin/groups/", headers=h).json()
    groups = groups if isinstance(groups, list) else groups.get("items", groups.get("groups", []))
    assert group["id"] not in [g["id"] for g in groups]

    assert client.get(f"/admin/groups/{group['id']}/students", headers=h).status_code in (403, 404)

    payments = client.get("/payments/", headers=h).json()
    payments = payments if isinstance(payments, list) else payments.get("items", payments.get("payments", []))
    assert all(p.get("student_id") != center["student"]["user"]["id"] for p in payments)

    # Adding the other center's student to our group must fail
    stranger = create_user(client, other["token"], "student")
    r = client.post(f"/admin/groups/{group['id']}/students", json={"student_id": stranger["user"]["id"]},
                    headers=auth(center["owner"]["token"]))
    assert r.status_code in (400, 403, 404), r.text
