from app.core import auth_sessions
from app.core.config import settings
from app.core.database import SessionLocal
from app.core.models.auth_records import AuditLog

from conftest import PASSWORD, auth, new_phone, register_center


def audit_actions(user_id):
    db = SessionLocal()
    try:
        return [a.action for a in db.query(AuditLog).filter(AuditLog.user_id == user_id).order_by(AuditLog.id)]
    finally:
        db.close()


def login(client, phone, password=PASSWORD):
    return client.post("/auth/login", json={"login": phone, "password": password})


# ─────────────── refresh tokens ───────────────

def test_login_returns_refresh_token_that_rotates(client):
    reg = register_center(client)
    assert reg["token"]
    first = login(client, reg["phone"]).json()["refresh_token"]

    r = client.post("/auth/refresh", json={"refresh": first})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["access_token"] and body["refresh_token"] != first
    assert client.get("/auth/me", headers=auth(body["access_token"])).status_code == 200

    # The rotated-out token no longer works
    assert client.post("/auth/refresh", json={"refresh": first}).status_code == 401


def test_reusing_a_rotated_token_revokes_the_whole_session(client):
    reg = register_center(client)
    stolen = login(client, reg["phone"]).json()["refresh_token"]
    current = client.post("/auth/refresh", json={"refresh": stolen}).json()["refresh_token"]

    assert client.post("/auth/refresh", json={"refresh": stolen}).status_code == 401
    # The legitimate holder is signed out too, since the token was evidently copied
    assert client.post("/auth/refresh", json={"refresh": current}).status_code == 401
    assert "refresh.reuse_detected" in audit_actions(reg["user"]["id"])


def test_logout_revokes_refresh_token(client):
    reg = register_center(client)
    refresh = login(client, reg["phone"]).json()["refresh_token"]
    assert client.post("/auth/logout", json={"refresh": refresh}).status_code == 200
    assert client.post("/auth/refresh", json={"refresh": refresh}).status_code == 401
    assert client.post("/auth/refresh", json={"refresh": "garbage"}).status_code == 401


def test_register_and_code_login_also_start_a_session(client, center):
    r = client.post("/auth/login-code", json={"code": center["student"]["user"]["access_code"]})
    assert r.json().get("refresh_token")
    phone = new_phone()
    r = client.post("/auth/register", json={
        "full_name": "A B", "phone_number": f"+998{phone}", "password": PASSWORD, "role": "super_admin",
        "institution_name": "Refresh Markaz", "institution_type": "CENTER", "region": "Toshkent", "branch_count": 1,
    })
    assert r.json().get("refresh_token")


# ─────────────── audit log ───────────────

def test_audit_records_register_and_logins(client):
    reg = register_center(client)
    login(client, reg["phone"])
    login(client, reg["phone"], "wrong-password")
    actions = audit_actions(reg["user"]["id"])
    assert actions[0] == "register"
    assert "login.success" in actions

    db = SessionLocal()
    try:
        failed = db.query(AuditLog).filter(AuditLog.action == "login.failed").all()
        assert any(a.details and a.details.get("login") == reg["phone"] for a in failed)
    finally:
        db.close()


def test_impersonation_is_audited(client, center):
    r = client.post(f"/auth/impersonate/{center['teacher']['user']['id']}", headers=auth(center["owner"]["token"]))
    assert r.status_code == 200, r.text
    assert "impersonate" in audit_actions(center["teacher"]["user"]["id"])


# ─────────────── phone verification ───────────────

def _code_for(phone_local, monkeypatch, client):
    sent = {}
    monkeypatch.setattr("app.shared.services.sms_service.send_sms", lambda phone, text: sent.update(phone=phone, text=text) or True)
    r = client.post("/auth/phone/send-code", json={"phone_number": phone_local})
    assert r.status_code == 200, r.text
    return sent["text"].split(": ")[1][:6]


def test_phone_code_verifies_once_and_unlocks_registration(client, monkeypatch):
    phone = new_phone()
    code = _code_for(phone, monkeypatch, client)

    bad = client.post("/auth/phone/verify", json={"phone_number": phone, "code": "000000" if code != "000000" else "111111"})
    assert bad.status_code == 400
    ok = client.post("/auth/phone/verify", json={"phone_number": phone, "code": code})
    assert ok.status_code == 200, ok.text
    proof = ok.json()["phone_verification_token"]
    # A code can be used only once
    assert client.post("/auth/phone/verify", json={"phone_number": phone, "code": code}).status_code == 400

    monkeypatch.setattr(settings, "REQUIRE_PHONE_VERIFICATION", True)
    body = {"full_name": "V U", "phone_number": f"+998{phone}", "password": PASSWORD, "role": "super_admin",
            "institution_name": "Verified Markaz", "institution_type": "CENTER", "region": "Toshkent", "branch_count": 1}
    assert client.post("/auth/register", json=body).status_code == 400
    r = client.post("/auth/register", json={**body, "phone_verification_token": proof})
    assert r.status_code == 201, r.text


def test_phone_code_locks_after_too_many_attempts(client, monkeypatch):
    phone = new_phone()
    code = _code_for(phone, monkeypatch, client)
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(auth_sessions.PHONE_CODE_MAX_ATTEMPTS):
        assert client.post("/auth/phone/verify", json={"phone_number": phone, "code": wrong}).status_code == 400
    assert client.post("/auth/phone/verify", json={"phone_number": phone, "code": code}).status_code == 400


def test_phone_code_resend_is_throttled(client, monkeypatch):
    phone = new_phone()
    _code_for(phone, monkeypatch, client)
    assert client.post("/auth/phone/send-code", json={"phone_number": phone}).status_code == 429
    assert client.post("/auth/phone/send-code", json={"phone_number": "123"}).status_code == 400


def test_audit_log_endpoint_is_scoped_to_the_institution(client, center):
    login(client, center["teacher"]["phone"])
    r = client.get("/admin/audit-logs", headers=auth(center["owner"]["token"]))
    assert r.status_code == 200, r.text
    items = r.json()["items"]
    assert any(i["action"] == "login.success" and i["user_id"] == center["teacher"]["user"]["id"] for i in items)
    assert all(i["user_id"] in {center[k]["user"]["id"] for k in ("owner", "teacher", "student")} for i in items)

    only_logins = client.get("/admin/audit-logs?action=login.", headers=auth(center["owner"]["token"])).json()
    assert only_logins["items"] and all(i["action"].startswith("login.") for i in only_logins["items"])

    other = register_center(client)
    theirs = client.get("/admin/audit-logs", headers=auth(other["token"])).json()["items"]
    assert center["teacher"]["user"]["id"] not in [i["user_id"] for i in theirs]
    assert client.get("/admin/audit-logs", headers=auth(center["student"]["token"])).status_code == 403
