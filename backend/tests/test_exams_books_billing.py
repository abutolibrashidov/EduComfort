"""Exams, IELTS mocks, the teacher book library and platform billing, checked
through the endpoints the frontend calls."""
from app.core.database import SessionLocal
from app.core.models.user import User

from conftest import PASSWORD, auth, register_center


def make_subject(client, center, name="Ingliz tili"):
    r = client.post("/subjects/", json={"name": name}, headers=auth(center["owner"]["token"]))
    assert r.status_code == 201, r.text
    return r.json()


def make_platform_owner(client):
    reg = register_center(client)
    db = SessionLocal()
    try:
        db.query(User).filter(User.id == reg["user"]["id"]).update({User.is_platform_admin: True})
        db.commit()
    finally:
        db.close()
    r = client.post("/auth/login", json={"login": reg["phone"], "password": PASSWORD})
    return r.json()["access_token"]


# ─────────────── exams ───────────────

def test_exam_lifecycle_with_auto_grading(client, center):
    teacher, student = center["teacher"], center["student"]
    subject = make_subject(client, center, "Matematika imtihon")

    r = client.post("/exams", headers=auth(teacher["token"]), json={
        "title": "Choraklik", "subject_id": subject["id"], "total_points": 2, "passing_score": 50})
    assert r.status_code == 201, r.text
    exam_id = r.json()["id"]

    questions = []
    for n, correct in enumerate(("A", "B"), start=1):
        q = client.post(f"/exams/{exam_id}/questions", headers=auth(teacher["token"]), json={
            "question_text": f"{n}-savol", "sequence_order": n, "points": 1,
            "option_a": "1", "option_b": "2", "option_c": "3", "option_d": "4", "correct_answer": correct})
        assert q.status_code == 201, q.text
        questions.append(q.json()["id"])

    # Draft exams can't be taken
    assert client.post(f"/exams/{exam_id}/start-submission", headers=auth(student["token"])).status_code == 400
    assert client.put(f"/exams/{exam_id}/publish", headers=auth(teacher["token"])).status_code == 200

    listed = client.get("/exams", headers=auth(student["token"]))
    assert listed.status_code == 200, listed.text
    assert exam_id in [e["id"] for e in listed.json()]

    sub = client.post(f"/exams/{exam_id}/start-submission", headers=auth(student["token"]))
    assert sub.status_code == 201, sub.text
    sub_id = sub.json()["id"]
    for qid, answer in zip(questions, ("A", "D")):
        r = client.post(f"/exams/{sub_id}/submit-answer", headers=auth(student["token"]),
                        json={"question_id": qid, "answer_text": answer})
        assert r.status_code == 200, r.text

    done = client.post(f"/exams/{sub_id}/submit", headers=auth(student["token"]))
    assert done.status_code == 200, done.text
    body = done.json()
    assert body["status"] in ("submitted", "graded")
    earned = sum(a.get("points_earned") or 0 for a in body.get("answers", []))
    assert earned == 1

    # Teacher sees the submission; another student can't touch it
    seen = client.get(f"/exams/{exam_id}/submissions", headers=auth(teacher["token"]))
    assert seen.status_code == 200 and sub_id in [s["id"] for s in seen.json()]
    other = register_center(client)
    assert client.get(f"/exams/{exam_id}", headers=auth(other["token"])).status_code == 403
    assert client.get("/exams/dashboard", headers=auth(student["token"])).status_code == 200
    assert client.get("/exams/student/grouped", headers=auth(student["token"])).status_code == 200


def test_students_cannot_create_exams(client, center):
    subject = make_subject(client, center, "Fizika")
    r = client.post("/exams", headers=auth(center["student"]["token"]),
                    json={"title": "X", "subject_id": subject["id"]})
    assert r.status_code == 403


# ─────────────── IELTS ───────────────

def test_ielts_mock_flow(client, center):
    teacher, student = center["teacher"], center["student"]
    r = client.post("/ielts/exams", headers=auth(teacher["token"]), json={"title": "Mock 1", "exam_type": "full"})
    assert r.status_code == 201, r.text
    exam_id = r.json()["id"]

    passage = client.post(f"/ielts/exams/{exam_id}/reading/passages", headers=auth(teacher["token"]),
                          json={"title": "P1", "passage_text": "Some text", "passage_number": 1})
    assert passage.status_code == 201, passage.text

    assert client.post(f"/ielts/exams/{exam_id}/start", headers=auth(student["token"])).status_code == 403
    assert client.put(f"/ielts/exams/{exam_id}/publish", headers=auth(teacher["token"])).status_code == 200
    assert client.get("/ielts/exams", headers=auth(student["token"])).status_code == 200
    start = client.post(f"/ielts/exams/{exam_id}/start", headers=auth(student["token"]))
    assert start.status_code == 201, start.text
    # Another center neither sees nor can take this mock
    other = register_center(client)
    assert exam_id not in [e["id"] for e in client.get("/ielts/exams", headers=auth(other["token"])).json()]
    assert client.get(f"/ielts/exams/{exam_id}", headers=auth(other["token"])).status_code == 404

    perf = client.get(f"/ielts/student/{student['user']['id']}/performance", headers=auth(student["token"]))
    assert perf.status_code == 200, perf.text


# ─────────────── books ───────────────

PDF = (b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n"
       b"3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n")


def test_teacher_uploads_and_assigns_a_book(client, center):
    teacher, student = center["teacher"], center["student"]
    up = client.post("/books/upload", headers=auth(teacher["token"]), data={"title": "Grammar"},
                     files={"file": ("grammar.pdf", PDF, "application/pdf")})
    assert up.status_code == 200, up.text
    book_id = up.json().get("book_id") or up.json().get("id")
    assert book_id

    library = client.get("/books/my-library", headers=auth(teacher["token"]))
    assert library.status_code == 200, library.text
    assert book_id in [b["id"] for b in library.json()]

    r = client.post("/books/assign", headers=auth(teacher["token"]),
                    json={"book_id": book_id, "assigned_to_student_id": student["user"]["id"]})
    assert r.status_code == 200, r.text
    mine = client.get("/books/my-books", headers=auth(student["token"]))
    assert mine.status_code == 200, mine.text
    assert any(b["title"] == "Grammar" for b in mine.json())

    assert client.post("/books/upload", headers=auth(student["token"]), data={"title": "X"},
                       files={"file": ("x.pdf", PDF, "application/pdf")}).status_code == 403


# ─────────────── billing ───────────────

def test_platform_owner_subscribes_blocks_and_unblocks(client, center):
    owner_token = make_platform_owner(client)
    inst_id = center["owner"]["user"]["institution_id"]
    admin, student = center["owner"], center["student"]

    assert client.get("/billing/plans").status_code == 200
    # A center owner is not the platform owner
    assert client.get("/billing/subscriptions", headers=auth(admin["token"])).status_code == 403

    r = client.post(f"/billing/institutions/{inst_id}/subscribe", headers=auth(owner_token),
                    json={"plan": "small", "monthly_price": 200000, "contact_phone": "+998901234567"})
    assert r.status_code == 200, r.text
    mine = client.get("/billing/my-subscription", headers=auth(admin["token"]))
    assert mine.status_code == 200, mine.text

    assert client.post(f"/billing/institutions/{inst_id}/block", headers=auth(owner_token)).status_code == 200
    # Everyone in a blocked center is stopped, but the owner can still reach billing to pay
    blocked = client.get("/student/dashboard", headers=auth(student["token"]))
    assert blocked.status_code == 402 and blocked.json()["detail"]["code"] == "institution_blocked"
    assert client.get("/admin/groups/", headers=auth(admin["token"])).status_code == 402
    assert client.get("/billing/my-subscription", headers=auth(admin["token"])).status_code == 200
    assert client.get("/auth/me", headers=auth(admin["token"])).status_code == 200

    assert client.post(f"/billing/institutions/{inst_id}/record-payment", headers=auth(owner_token)).status_code == 200
    assert client.get("/student/dashboard", headers=auth(student["token"])).status_code == 200


def test_payment_webhooks_reject_unsigned_requests(client):
    r = client.post("/billing/click-webhook", data={"action": "1", "merchant_trans_id": "1", "amount": "1"})
    assert r.json().get("error") == -1
    assert client.post("/billing/uzum-webhook", json={"transaction_id": 1, "status": "COMPLETED"}).status_code == 403
