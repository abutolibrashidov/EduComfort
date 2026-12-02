from conftest import PASSWORD, auth, new_phone, register_center


def test_register_center_returns_token_and_owner(client):
    reg = register_center(client)
    assert reg["user"]["role"] == "super_admin"
    assert reg["user"]["institution_id"]
    me = client.get("/auth/me", headers=auth(reg["token"]))
    assert me.status_code == 200, me.text


def test_login_accepts_any_phone_format(client):
    reg = register_center(client)
    p = reg["phone"]
    for login in (p, f"998{p}", f"+998{p}", f"{p[:2]} {p[2:5]} {p[5:7]} {p[7:]}", f"+998 ({p[:2]}) {p[2:5]}-{p[5:7]}-{p[7:]}"):
        r = client.post("/auth/login", json={"login": login, "password": PASSWORD})
        assert r.status_code == 200, (login, r.text)


def test_login_wrong_password_is_401(client):
    reg = register_center(client)
    r = client.post("/auth/login", json={"login": reg["phone"], "password": "wrong-pass"})
    assert r.status_code == 401


def test_duplicate_phone_is_rejected(client):
    reg = register_center(client)
    r = client.post("/auth/register", json={
        "full_name": "Dup", "phone_number": f"+998{reg['phone']}", "password": PASSWORD, "role": "super_admin",
        "institution_name": "Dup Markaz", "institution_type": "CENTER", "region": "Toshkent", "branch_count": 1,
    })
    assert r.status_code == 400
    assert "Phone" in r.json()["detail"]


def test_register_check_reports_taken_and_available(client):
    reg = register_center(client)
    r = client.post("/auth/register/check", json={"phone_number": reg["phone"]})
    assert r.json()["phone"] == "taken"
    r = client.post("/auth/register/check", json={"phone_number": new_phone()})
    assert r.json()["phone"] == "available"


def test_register_rejects_privileged_roles_and_bad_input(client):
    base = {"full_name": "X", "password": PASSWORD, "institution_name": "Y", "institution_type": "CENTER",
            "region": "Toshkent", "branch_count": 1}
    r = client.post("/auth/register", json={**base, "phone_number": f"+998{new_phone()}", "role": "platform_owner"})
    assert r.status_code == 403
    r = client.post("/auth/register", json={**base, "phone_number": "12345", "role": "super_admin"})
    assert r.status_code == 400


def test_school_registration_seeds_academic_structure(client):
    reg = register_center(client, inst_type="SCHOOL")
    h = auth(reg["token"])
    years = client.get("/academic-years/", headers=h)
    assert years.status_code == 200, years.text
    assert len(years.json()) >= 1
    levels = client.get("/grade-levels/", headers=h)
    assert levels.status_code == 200, levels.text
    assert len(levels.json()) == 11


def test_student_can_sign_in_with_access_code(client, center):
    code = center["student"]["user"].get("access_code")
    assert code, center["student"]["user"]
    r = client.post("/auth/login-code", json={"code": code})
    assert r.status_code == 200, r.text
    assert r.json()["user"]["role"] == "student"


def test_swagger_token_endpoint(client):
    reg = register_center(client)
    r = client.post("/auth/token", data={"username": reg["phone"], "password": PASSWORD})
    assert r.status_code == 200, r.text
    assert r.json()["access_token"]


def test_auth_config_tells_the_form_whether_sms_is_required(client, monkeypatch):
    from app.core.config import settings
    assert client.get("/auth/config").json() == {"phone_verification_required": False}
    monkeypatch.setattr(settings, "REQUIRE_PHONE_VERIFICATION", True)
    assert client.get("/auth/config").json() == {"phone_verification_required": True}
