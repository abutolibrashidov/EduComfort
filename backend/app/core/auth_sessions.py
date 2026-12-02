"""Refresh-token sessions, audit logging and SMS phone verification for /auth."""
import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException, Request, status
from jose import JWTError, jwt
from loguru import logger
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.models.auth_records import AuditLog, PhoneVerification, RefreshToken
from app.core.models.user import User
from app.core.security import ALGORITHM, SECRET_KEY

PHONE_CODE_TTL = timedelta(minutes=5)
PHONE_CODE_MAX_ATTEMPTS = 5
PHONE_CODE_RESEND_AFTER = timedelta(seconds=60)
PHONE_PROOF_TTL = timedelta(minutes=30)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(dt: datetime) -> datetime:
    # SQLite hands back naive datetimes; everything here is stored in UTC
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _client(request: Optional[Request]) -> tuple[Optional[str], Optional[str]]:
    if request is None:
        return None, None
    ip = request.client.host if request.client else None
    agent = (request.headers.get("user-agent") or "")[:255] or None
    return ip, agent


# ─────────────────────────── Audit log ───────────────────────────

def record_audit(db: Session, action: str, request: Optional[Request] = None, user: Optional[User] = None,
                 actor: Optional[User] = None, **details) -> None:
    """Store one audit event. Never lets a logging failure break the request."""
    ip, agent = _client(request)
    try:
        db.add(AuditLog(
            action=action,
            user_id=user.id if user else None,
            actor_id=actor.id if actor else None,
            institution_id=user.institution_id if user else None,
            ip=ip,
            user_agent=agent,
            details=details or None,
        ))
        db.commit()
    except Exception as exc:  # pragma: no cover - defensive
        db.rollback()
        logger.error(f"Audit log write failed for {action}: {exc}")


# ─────────────────────────── Refresh tokens ───────────────────────────

def issue_refresh_token(db: Session, user: User, request: Optional[Request] = None,
                        family: Optional[str] = None) -> str:
    raw = secrets.token_urlsafe(48)
    ip, agent = _client(request)
    db.add(RefreshToken(
        user_id=user.id,
        token_hash=_sha256(raw),
        family=family or secrets.token_hex(16),
        expires_at=_now() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        ip=ip,
        user_agent=agent,
    ))
    db.commit()
    return raw


def _invalid_refresh() -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")


def rotate_refresh_token(db: Session, raw: str, request: Optional[Request] = None) -> tuple[User, str]:
    """Swap a valid refresh token for a new one. Reuse of a rotated token revokes its whole family."""
    record = db.query(RefreshToken).filter(RefreshToken.token_hash == _sha256(raw or "")).first()
    if not record:
        raise _invalid_refresh()

    if record.revoked_at is not None:
        db.query(RefreshToken).filter(RefreshToken.family == record.family, RefreshToken.revoked_at.is_(None)) \
            .update({RefreshToken.revoked_at: _now()}, synchronize_session=False)
        db.commit()
        user = db.get(User, record.user_id)
        record_audit(db, "refresh.reuse_detected", request, user=user, family=record.family)
        raise _invalid_refresh()

    if _aware(record.expires_at) <= _now():
        raise _invalid_refresh()

    user = db.get(User, record.user_id)
    if not user or not user.is_active:
        raise _invalid_refresh()

    record.revoked_at = _now()
    db.commit()
    return user, issue_refresh_token(db, user, request, family=record.family)


def revoke_refresh_token(db: Session, raw: str) -> Optional[RefreshToken]:
    record = db.query(RefreshToken).filter(RefreshToken.token_hash == _sha256(raw or "")).first()
    if record and record.revoked_at is None:
        record.revoked_at = _now()
        db.commit()
    return record


def revoke_all_for_user(db: Session, user_id: int) -> None:
    db.query(RefreshToken).filter(RefreshToken.user_id == user_id, RefreshToken.revoked_at.is_(None)) \
        .update({RefreshToken.revoked_at: _now()}, synchronize_session=False)
    db.commit()


# ─────────────────────────── Phone verification ───────────────────────────

def _code_hash(phone: str, code: str) -> str:
    return hmac.new(SECRET_KEY.encode(), f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()


def start_phone_verification(db: Session, phone: str) -> str:
    """Create a 6-digit code for `phone` (already normalized) and return it for sending."""
    latest = db.query(PhoneVerification).filter(PhoneVerification.phone_number == phone) \
        .order_by(PhoneVerification.id.desc()).first()
    if latest and latest.created_at and _aware(latest.created_at) > _now() - PHONE_CODE_RESEND_AFTER:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                            detail="Please wait before requesting a new code")

    code = f"{secrets.randbelow(1_000_000):06d}"
    db.add(PhoneVerification(
        phone_number=phone,
        code_hash=_code_hash(phone, code),
        attempts=0,
        expires_at=_now() + PHONE_CODE_TTL,
        created_at=_now(),
    ))
    db.commit()
    return code


def check_phone_code(db: Session, phone: str, code: str) -> str:
    """Validate the latest code for `phone` and return a short-lived proof token."""
    record = db.query(PhoneVerification).filter(
        PhoneVerification.phone_number == phone, PhoneVerification.verified_at.is_(None),
    ).order_by(PhoneVerification.id.desc()).first()
    invalid = HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired code")
    if not record or _aware(record.expires_at) <= _now() or record.attempts >= PHONE_CODE_MAX_ATTEMPTS:
        raise invalid

    record.attempts += 1
    if not hmac.compare_digest(record.code_hash, _code_hash(phone, (code or "").strip())):
        db.commit()
        raise invalid

    record.verified_at = _now()
    db.commit()
    return jwt.encode({"purpose": "phone_verified", "phone": phone, "exp": _now() + PHONE_PROOF_TTL},
                      SECRET_KEY, algorithm=ALGORITHM)


def phone_proof_matches(token: Optional[str], phone: str) -> bool:
    if not token:
        return False
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except JWTError:
        return False
    return payload.get("purpose") == "phone_verified" and payload.get("phone") == phone
