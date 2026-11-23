"""Shared helpers for the 12-digit access code used by students and teachers."""
import secrets
import string

from sqlalchemy.orm import Session

CODE_LENGTH = 12
CODE_SPLIT = 7


def normalize_access_code(value: str) -> str:
    """Accept '1372359 89043', '137 235 989 043' or '137235989043'."""
    return "".join(ch for ch in (value or "") if ch.isdigit())


def format_access_code(code: str | None) -> str:
    """Display form: 1372359 89043."""
    if not code:
        return ""
    digits = normalize_access_code(code)
    if len(digits) == CODE_LENGTH:
        return f"{digits[:CODE_SPLIT]} {digits[CODE_SPLIT:]}"
    return digits


CODE_ROLES = ("student", "teacher", "school_teacher")


def ensure_access_codes(db: Session) -> int:
    """Startup self-heal: add the users.access_code column if the f004 migration was
    never run, then issue codes to students/teachers created before code sign-in.

    Without this, a missing column breaks every login and learners without a code
    (and with an admin-generated random password) cannot sign in at all.
    """
    from sqlalchemy import inspect, text
    from app.core.models.user import User

    bind = db.get_bind()
    columns = {c["name"] for c in inspect(bind).get_columns("users")}
    if "access_code" not in columns:
        db.execute(text("ALTER TABLE users ADD COLUMN access_code VARCHAR(20)"))
        db.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_access_code ON users (access_code)"))
        db.commit()

    users = db.query(User).filter(User.access_code.is_(None), User.role.in_(CODE_ROLES)).all()
    for user in users:
        user.access_code = generate_access_code(db)
        db.flush()
    db.commit()
    return len(users)


def generate_access_code(db: Session) -> str:
    """Create a unique code; its 7-digit ID prefix must also be unique."""
    from app.core.models.user import User

    while True:
        code = "".join(secrets.choice(string.digits) for _ in range(CODE_LENGTH))
        prefix = code[:CODE_SPLIT]
        exists = db.query(User.id).filter(
            (User.access_code == code) | (User.access_code.like(f"{prefix}%"))
        ).first()
        if not exists:
            return code
