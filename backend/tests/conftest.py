"""Test setup: every test session runs against a throwaway SQLite database.

DATABASE_URL must be set before anything under `app` is imported, because the
engine is created at import time.
"""
import os
import tempfile
import itertools

import pytest

_DB_FILE = os.path.join(tempfile.mkdtemp(prefix="educomfort-tests-"), "test.db")
os.environ["DATABASE_URL"] = f"sqlite:///{_DB_FILE}"
os.environ.setdefault("ENVIRONMENT", "test")

from fastapi.testclient import TestClient  # noqa: E402

import app.models  # noqa: E402,F401  registers every table
from app.core.models.base import Base  # noqa: E402
from app.core.database import engine  # noqa: E402
from app.main import app as fastapi_app  # noqa: E402
from app.core.routers import auth as auth_router  # noqa: E402
from app.shared.routers import public as public_router  # noqa: E402
import app.main as main_module  # noqa: E402

PASSWORD = "Secret123"
_phones = itertools.count(1000001)


@pytest.fixture(scope="session", autouse=True)
def _schema():
    Base.metadata.create_all(bind=engine)
    # Rate limits would make a test run depend on how fast it goes
    for limiter in (main_module.limiter, auth_router.limiter, public_router.limiter):
        limiter.enabled = False
    fastapi_app.state.limiter.enabled = False
    yield
    engine.dispose()


@pytest.fixture(scope="session")
def client():
    return TestClient(fastapi_app)


def new_phone() -> str:
    """A unique, valid Uzbek mobile number in local form ("93 xxx xx xx")."""
    n = str(next(_phones))
    return f"93{n[-7:]}"


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def register_center(client, inst_type="CENTER", **overrides):
    phone = new_phone()
    body = {
        "full_name": "Owner Test",
        "phone_number": f"+998{phone}",
        "password": PASSWORD,
        "role": "super_admin",
        "institution_name": f"Markaz {phone}",
        "institution_type": inst_type,
        "region": "Toshkent",
        "branch_count": 1,
        **overrides,
    }
    r = client.post("/auth/register", json=body)
    assert r.status_code == 201, r.text
    data = r.json()
    return {"token": data["access_token"], "user": data["user"], "phone": phone}


def create_user(client, admin_token, role, **extra):
    phone = new_phone()
    body = {"first_name": f"{role.title()}", "last_name": "Test", "phone_number": f"+998{phone}",
            "password": PASSWORD, "role": role, **extra}
    r = client.post("/admin/users/", json=body, headers=auth(admin_token))
    assert r.status_code in (200, 201), r.text
    user = r.json()
    login = client.post("/auth/login", json={"login": phone, "password": PASSWORD})
    assert login.status_code == 200, login.text
    return {"token": login.json()["access_token"], "user": user, "phone": phone}


@pytest.fixture
def center(client):
    """A fresh learning center with its owner, one teacher and one student."""
    owner = register_center(client)
    teacher = create_user(client, owner["token"], "teacher")
    student = create_user(client, owner["token"], "student")
    return {"owner": owner, "teacher": teacher, "student": student}
