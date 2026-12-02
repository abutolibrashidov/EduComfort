"""Fills the "Sodiqov" learning centre with a small, realistic starting set through the real admin API:
two subjects, one English and one Maths teacher, one student in each, and their groups.

Run from backend/:  venv\\Scripts\\python -m app.data.seed_sodiqov_demo
Safe to re-run: existing people (by phone) and groups (by name) are reused.

Sign-in (phone + password) for the people created here:
    Malika Rashidova   (teacher, Ingliz tili)  +998907100101  Malika#2026
    Jahongir Usmonov   (teacher, Matematika)   +998907100102  Jahongir#2026
    Dilshod Karimov    (student, Ingliz tili)  +998907100201  Dilshod#2026
    Zarina Tursunova   (student, Matematika)   +998907100202  Zarina#2026
"""
from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.core.models.user import User
from app.core.security import create_access_token
from app.main import app

INSTITUTION = "Sodiqov"

SUBJECTS = [("Ingliz tili", "ENG", "#2563EB"), ("Matematika", "MATH", "#059669")]
TEACHERS = [
    ("Malika", "Rashidova", "+998907100101", "Malika#2026", "Ingliz tili"),
    ("Jahongir", "Usmonov", "+998907100102", "Jahongir#2026", "Matematika"),
]
STUDENTS = [
    ("Dilshod", "Karimov", "+998907100201", "Dilshod#2026", "Ingliz tili"),
    ("Zarina", "Tursunova", "+998907100202", "Zarina#2026", "Matematika"),
]
GROUPS = {
    "Ingliz tili": dict(name="Ingliz tili · Beginner · Ertalab", days_of_week="Mon,Wed,Fri", start_time="09:00:00", end_time="10:30:00"),
    "Matematika": dict(name="Matematika · 7-sinf · Kechki", days_of_week="Tue,Thu,Sat", start_time="16:00:00", end_time="17:30:00"),
}


def ok(res, what):
    if res.status_code >= 400:
        raise SystemExit(f"{what} failed: {res.status_code} {res.text[:300]}")
    print(f"  ok  {what}")
    return res.json()


def main():
    db = SessionLocal()
    owner = db.query(User).filter(User.role == "super_admin", User.institution.has(name=INSTITUTION)).first()
    if not owner:
        raise SystemExit(f'No owner found for "{INSTITUTION}"')
    client = TestClient(app)
    client.headers["Authorization"] = f"Bearer {create_access_token({'sub': str(owner.id), 'role': 'super_admin'})}"
    print(f"Owner: {owner.first_name} {owner.last_name} (institution {owner.institution_id})")

    subjects = {s["name"]: s["id"] for s in ok(client.get("/subjects/"), "list subjects")}
    for name, code, color in SUBJECTS:
        if name not in subjects:
            subjects[name] = ok(client.post("/subjects/", json={"name": name, "code": code, "color": color}), f"subject {name}")["id"]

    branches = ok(client.get("/branches/"), "list branches")
    branch_id = (branches[0] if isinstance(branches, list) else branches.get("items", [{}])[0]).get("id")

    def person(first, last, phone, password, role):
        existing = db.query(User).filter(User.phone_number == phone).first()
        if existing:
            print(f"  --  {first} {last} already exists (#{existing.id})")
            return existing.id
        body = {"first_name": first, "last_name": last, "phone_number": phone, "password": password, "role": role}
        return ok(client.post("/admin/users/", json=body), f"{role} {first} {last}")["id"]

    teacher_ids = {subj: person(f, l, p, pw, "teacher") for f, l, p, pw, subj in TEACHERS}
    student_ids = {subj: person(f, l, p, pw, "student") for f, l, p, pw, subj in STUDENTS}

    groups = ok(client.get("/admin/groups/"), "list groups")
    groups = groups if isinstance(groups, list) else groups.get("items", [])
    by_name = {g["name"]: g["id"] for g in groups}
    for subj, spec in GROUPS.items():
        gid = by_name.get(spec["name"])
        if not gid:
            body = {**spec, "subject_id": subjects[subj], "teacher_id": teacher_ids[subj], "branch_id": branch_id,
                    "level": "beginner", "max_students": 15, "status": "active", "is_active": True}
            gid = ok(client.post("/admin/groups/", json=body), f"group {spec['name']}")["id"]
        res = client.post(f"/admin/groups/{gid}/students", json={"student_id": student_ids[subj]})
        if res.status_code < 400:
            print(f"  ok  enrol student #{student_ids[subj]} in group #{gid}")
        else:
            print(f"  --  enrol #{student_ids[subj]} in #{gid}: {res.status_code} {res.text[:120]}")
    print("Done.")


if __name__ == "__main__":
    main()
