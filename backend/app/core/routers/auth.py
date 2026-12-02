from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session
from datetime import datetime, timedelta
from loguru import logger

from app.core.database import get_db
from app.core.models.user import User
from app.core.config import settings
from app.core.google_auth import google_enabled, verify_google_token
from app.core import telegram_login
from app.core.schemas.auth import (
    LoginRequest, CodeLoginRequest, TokenResponse, ForgotPasswordRequest,
    ResetPasswordRequest, GoogleAuthRequest, GoogleConfigResponse,
    RefreshRequest, PhoneSendCodeRequest, PhoneVerifyRequest,
)
from app.core.access_code import normalize_access_code, CODE_LENGTH, CODE_ROLES
from app.core import auth_sessions
from app.core.security import verify_password, create_access_token, get_password_hash, SECRET_KEY, ALGORITHM
from app.auth.dependencies import get_current_user
from app.constants.roles import Role
from jose import JWTError

from slowapi import Limiter
from slowapi.util import get_remote_address
limiter = Limiter(key_func=get_remote_address)

router = APIRouter(prefix="/auth", tags=["Auth"])


def _password_fingerprint(user: User) -> str:
    import hashlib
    return hashlib.sha256((user.password_hash or "").encode()).hexdigest()[:16]


def _login_filter(login_val: str):
    """Match a user by email (case-insensitive) or phone in any common Uzbek format.

    "90 123 45 67", "901234567", "998901234567" and "+998 (90) 123-45-67" all resolve
    to the stored "+998901234567" form.
    """
    import re
    from sqlalchemy import func, or_

    conditions = [func.lower(User.email) == login_val.lower(), User.phone_number == login_val]
    if re.fullmatch(r"[\d\s()+\-]+", login_val):
        digits = re.sub(r"\D", "", login_val)
        if len(digits) == 9:
            digits = "998" + digits
        if digits:
            conditions += [User.phone_number == "+" + digits, User.phone_number == digits]
    return or_(*conditions)


def _authenticate(db: Session, login_val: str, password: str) -> User:
    """Find the user by email/phone and check the password; raises 401/403 like /auth/login."""
    login_val = login_val.strip()
    logger.info(f"Login attempt: '{login_val}'")
    user = db.query(User).filter(_login_filter(login_val)).first()

    if not user:
        logger.warning(f"Login failed: user not found for '{login_val}'")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not verify_password(password, user.password_hash):
        logger.warning(f"Login failed: password mismatch for '{login_val}'")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not user.is_active:
        logger.warning(f"Login failed: inactive user '{login_val}'")
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is inactive")
    return user


# Limits are per IP. A whole class often signs in from one school network,
# so they must allow a classroom-sized burst.
@router.post("/login")
@limiter.limit("30/minute")
def login(request: Request, data: LoginRequest, db: Session = Depends(get_db)):
    """Login with email OR phone number (30 attempts per minute per IP)"""
    try:
        user = _authenticate(db, data.login, data.password)
        logger.info(f"Login successful for user_id={user.id}")
        auth_sessions.record_audit(db, "login.success", request, user=user, method="password")
        return _token_response(user, db, request)
    except HTTPException as exc:
        auth_sessions.record_audit(db, "login.failed", request, login=data.login.strip()[:100], status=exc.status_code)
        raise
    except Exception as e:
        logger.exception(f"Login critical error for '{data.login}': {e}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Login failed due to an internal error"
        )


@router.post("/login-code")
@limiter.limit("60/minute")
def login_with_code(request: Request, data: CodeLoginRequest, db: Session = Depends(get_db)):
    """Code-only sign-in for students and teachers (admin-issued 12-digit code)."""
    code = normalize_access_code(data.code)
    if len(code) != CODE_LENGTH or not code.isdigit():
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access code")

    user = db.query(User).filter(User.access_code == code, User.is_active).first()
    if not user:
        logger.warning(f"Code login failed for code={code}")
        auth_sessions.record_audit(db, "login.failed", request, method="code")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access code")
    role_value = user.role if isinstance(user.role, str) else user.role.value
    if role_value not in CODE_ROLES:
        logger.warning(f"Code login failed for code={code}")
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access code")

    logger.info(f"Code login successful for user_id={user.id}")
    auth_sessions.record_audit(db, "login.success", request, user=user, method="code")
    return _token_response(user, db, request)


@router.post("/token", response_model=TokenResponse)
@limiter.limit("5/minute")
def login_form(request: Request, form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    """OAuth2 password flow for Swagger's **Authorize** button.

    `username` takes the same email or phone number as `/auth/login`.
    """
    user = _authenticate(db, form.username, form.password)
    return _token_response(user, db, request)


@router.post("/refresh")
@limiter.limit("60/minute")
def refresh_session(request: Request, data: RefreshRequest, db: Session = Depends(get_db)):
    """Trade a refresh token for a new access token. The refresh token rotates: use the new one next time."""
    user, new_refresh = auth_sessions.rotate_refresh_token(db, data.refresh, request)
    result = _token_response(user)
    result["refresh_token"] = new_refresh
    return result


@router.post("/logout")
def logout(request: Request, data: RefreshRequest, db: Session = Depends(get_db)):
    """End this device's session by revoking its refresh token. Always succeeds."""
    record = auth_sessions.revoke_refresh_token(db, data.refresh)
    if record:
        auth_sessions.record_audit(db, "logout", request, user=db.get(User, record.user_id))
    return {"message": "Logged out"}


@router.get("/config")
def auth_config():
    """Public sign-up settings the registration form adapts to."""
    return {"phone_verification_required": settings.REQUIRE_PHONE_VERIFICATION}


@router.post("/phone/send-code")
@limiter.limit("5/minute")
def phone_send_code(request: Request, data: PhoneSendCodeRequest, db: Session = Depends(get_db)):
    """Text a 6-digit code to the number (valid 5 minutes, 5 tries, one new code per minute)."""
    from app.shared.services.sms_service import send_sms

    phone = normalize_uz_phone(data.phone_number)
    if not phone:
        raise HTTPException(status_code=400, detail="Invalid phone number")
    sms_configured = bool(settings.ESKIZ_EMAIL and settings.ESKIZ_PASSWORD)
    if settings.ENVIRONMENT == "production" and not sms_configured:
        raise HTTPException(status_code=503, detail="SMS is not configured")
    code = auth_sessions.start_phone_verification(db, phone)
    # Without Eskiz credentials (local dev) send_sms only logs the text, code included
    if not send_sms(phone, f"EduComfort tasdiqlash kodi: {code}. Kodni hech kimga bermang."):
        raise HTTPException(status_code=503, detail="Could not send SMS")
    return {"message": "Code sent", "expires_in": int(auth_sessions.PHONE_CODE_TTL.total_seconds())}


@router.post("/phone/verify")
@limiter.limit("20/minute")
def phone_verify(request: Request, data: PhoneVerifyRequest, db: Session = Depends(get_db)):
    """Check the SMS code. Returns `phone_verification_token` to pass to /auth/register."""
    phone = normalize_uz_phone(data.phone_number)
    if not phone:
        raise HTTPException(status_code=400, detail="Invalid phone number")
    token = auth_sessions.check_phone_code(db, phone, data.code)
    return {"verified": True, "phone_verification_token": token}


@router.post("/impersonate/{user_id}")
def impersonate_user(
    user_id: int,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Super Admin or Platform Owner can impersonate any user"""
    from app.security.permissions import is_super_admin, is_platform_owner
    is_platform_owner_check = is_platform_owner(current_user)
    is_inst_admin = is_super_admin(current_user)

    if not is_platform_owner_check and not is_inst_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions to impersonate")

    target_user = db.query(User).filter(User.id == user_id).first()
    if not target_user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if not is_platform_owner_check:
        if target_user.institution_id != current_user.institution_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot impersonate user from another institution")
        if is_platform_owner(target_user) or target_user.is_platform_admin:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot impersonate Platform Owner")

    logger.warning(f"Impersonation: user_id={current_user.id} -> user_id={target_user.id}")
    auth_sessions.record_audit(db, "impersonate", request, user=target_user, actor=current_user)

    role_value = target_user.role if isinstance(target_user.role, str) else target_user.role.value

    access_token = create_access_token({
        "sub": str(target_user.id),
        "user_id": target_user.id,
        "role": role_value,
        "email": target_user.email,
        "phone_number": target_user.phone_number,
        "first_name": target_user.first_name,
        "last_name": target_user.last_name,
        "branch_id": target_user.branch_id,
        "institution_id": target_user.institution_id,
        "institution_name": target_user.institution.name if target_user.institution else None,
        "institution_logo": target_user.institution.logo_url if target_user.institution else None,
        "institution_type": target_user.institution.institution_type if target_user.institution else "CENTER",
        "is_super_admin": target_user.is_super_admin,
        "is_platform_admin": target_user.is_platform_admin,
        "is_active": target_user.is_active
    })

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": {
            "id": target_user.id,
            "email": target_user.email,
            "phone_number": target_user.phone_number,
            "first_name": target_user.first_name,
            "last_name": target_user.last_name,
            "role": role_value,
        }
    }


def _token_response(user: User, db: Session | None = None, request: Request | None = None) -> dict:
    """Same token + user payload /auth/login returns.

    With a db session it also starts a refresh-token session (`refresh_token`).
    """
    role_value = user.role if isinstance(user.role, str) else user.role.value
    profile = {
        "id": user.id,
        "email": user.email,
        "phone_number": user.phone_number,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "role": role_value,
        "branch_id": user.branch_id,
        "institution_id": user.institution_id,
        "institution_name": user.institution.name if user.institution else None,
        "institution_logo": user.institution.logo_url if user.institution else None,
        "institution_type": user.institution.institution_type if user.institution else "CENTER",
        "is_super_admin": user.is_super_admin,
        "is_active": user.is_active,
    }
    access_token = create_access_token({
        **profile,
        "sub": str(user.id),
        "user_id": user.id,
        "is_platform_admin": user.is_platform_admin,
    })
    result = {"access_token": access_token, "token_type": "bearer", "user": profile}
    if db is not None:
        result["refresh_token"] = auth_sessions.issue_refresh_token(db, user, request)
    return result


@router.get("/google/config", response_model=GoogleConfigResponse)
def google_config():
    """Public Google sign-in settings for the frontend (button is hidden when disabled)."""
    return {"enabled": google_enabled(), "client_id": settings.GOOGLE_CLIENT_ID}


@router.post(
    "/google",
    responses={
        404: {"description": "No account uses this Google email yet — `detail` carries "
                             "`code: not_registered` plus the email and name to prefill registration"},
        401: {"description": "Invalid or foreign Google token"},
        403: {"description": "Account is inactive"},
    },
)
@limiter.limit("10/minute")
def google_login(request: Request, data: GoogleAuthRequest, db: Session = Depends(get_db)):
    """Sign in with Google. Matches an existing account by its verified Google email.

    New accounts are not created here: center/school owners register via
    `POST /auth/register` with `google_token`, everyone else is added by their institution.
    """
    identity = verify_google_token(data.token)
    from sqlalchemy import func
    user = db.query(User).filter(func.lower(User.email) == identity.email).first()

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "not_registered",
                "email": identity.email,
                "first_name": identity.first_name,
                "last_name": identity.last_name,
            },
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is inactive")

    if identity.picture and not user.avatar:
        user.avatar = identity.picture
        db.commit()

    logger.info(f"Google login successful for user_id={user.id}")
    auth_sessions.record_audit(db, "login.success", request, user=user, method="google")
    return _token_response(user, db, request)


@router.get("/telegram/config")
def telegram_config():
    """Whether "Sign in with Telegram" is available (needs the bot token and Redis)."""
    return {"enabled": telegram_login.telegram_login_enabled()}


@router.post("/telegram/start")
@limiter.limit("10/minute")
def telegram_start(request: Request):
    """Start a Telegram bot sign-in: returns the deep link, a confirmation code and a nonce to poll."""
    session = telegram_login.start_login()
    if not session:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Telegram sign-in is not configured")
    return session


@router.get("/telegram/status/{nonce}")
def telegram_status(nonce: str, request: Request, db: Session = Depends(get_db)):
    """Poll a Telegram sign-in. `status` is pending, ok (with the token), not_registered or expired."""
    state = telegram_login.read_status(nonce)
    if not state:
        return {"status": "expired"}
    if state.startswith("pending:"):
        return {"status": "pending"}
    telegram_login.consume(nonce)
    if state == "not_registered":
        return {"status": "not_registered"}

    user = db.query(User).filter(User.id == int(state.split(":", 1)[1])).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is inactive")
    logger.info(f"Telegram login successful for user_id={user.id}")
    auth_sessions.record_audit(db, "login.success", request, user=user, method="telegram")
    return {"status": "ok", **_token_response(user, db, request)}


# ─────────────────────────── Registration ───────────────────────────

_EMAIL_RE = None
MIN_PASSWORD_LENGTH = 8
MAX_BRANCHES_ON_SIGNUP = 20


def normalize_uz_phone(raw) -> str | None:
    """Return the canonical "+998XXXXXXXXX" form, or None if it isn't a valid Uzbek number.

    Accepts "90 123 45 67", "901234567", "998901234567", "+998 (90) 123-45-67".
    """
    import re
    if not raw or not isinstance(raw, str):
        return None
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 9:
        digits = "998" + digits
    if len(digits) != 12 or not digits.startswith("998"):
        return None
    return "+" + digits


def _clean_email(raw) -> str | None:
    import re
    global _EMAIL_RE
    if _EMAIL_RE is None:
        _EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    if not raw or not isinstance(raw, str) or not raw.strip():
        return None
    email = raw.strip().lower()
    if len(email) > 255 or not _EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Invalid email address")
    return email


def _taken(db: Session, phone: str | None, email: str | None) -> dict:
    """Which of phone/email already belong to an account."""
    from sqlalchemy import func
    result = {"phone": False, "email": False}
    if phone:
        # Older rows may hold the number without "+"
        result["phone"] = db.query(User.id).filter(
            User.phone_number.in_([phone, phone.lstrip("+")])
        ).first() is not None
    if email:
        result["email"] = db.query(User.id).filter(func.lower(User.email) == email).first() is not None
    return result


@router.post("/register/check")
@limiter.limit("20/minute")
def register_check(request: Request, data: dict, db: Session = Depends(get_db)):
    """Lets the sign-up form flag a taken phone/email before the last step.

    Returns availability only for the values sent; invalid values are reported as such.
    """
    phone_raw = data.get("phone_number")
    phone = normalize_uz_phone(phone_raw) if phone_raw else None
    try:
        email = _clean_email(data.get("email"))
    except HTTPException:
        email = None
    taken = _taken(db, phone, email)
    out = {}
    if phone_raw:
        out["phone"] = "invalid" if not phone else ("taken" if taken["phone"] else "available")
    if data.get("email"):
        out["email"] = "invalid" if not email else ("taken" if taken["email"] else "available")
    return out


def _seed_school(db: Session, institution_id: int):
    """Default academic year, grades 1–11 and four terms (chorak) for a new school."""
    from app.school.models.academic_year import AcademicYear
    from app.school.models.grade_level import GradeLevel
    from app.school.models.term import Term

    now = datetime.utcnow()
    # The school year starts in September: in Jan–Jul we are still in last year's.
    start_year = now.year if now.month >= 8 else now.year - 1
    year = AcademicYear(
        institution_id=institution_id,
        name=f"{start_year}-{start_year + 1}",
        start_date=datetime(start_year, 9, 1).date(),
        end_date=datetime(start_year + 1, 6, 30).date(),
        is_active=True,
    )
    db.add(year)
    db.flush()

    for grade_num in range(1, 12):
        db.add(GradeLevel(institution_id=institution_id, name=f"{grade_num}-sinf", sequence=grade_num))

    terms = [
        ("1-chorak", 1, (start_year, 9, 1), (start_year, 10, 31)),
        ("2-chorak", 2, (start_year, 11, 5), (start_year, 12, 28)),
        ("3-chorak", 3, (start_year + 1, 1, 10), (start_year + 1, 3, 20)),
        ("4-chorak", 4, (start_year + 1, 4, 1), (start_year + 1, 5, 25)),
    ]
    for name, seq, start, end in terms:
        db.add(Term(
            institution_id=institution_id,
            academic_year_id=year.id,
            name=name,
            sequence=seq,
            start_date=datetime(*start).date(),
            end_date=datetime(*end).date(),
            is_active=(seq == 1),
        ))


@router.post("/register", status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
def register(request: Request, data: dict, db: Session = Depends(get_db)):
    """
    Self-service sign-up.
    - role 'super_admin': creates a new Institution (CENTER or SCHOOL) with its branches
      and, for schools, a default academic year, grades and terms. Everything is created
      in ONE transaction, so a failure never leaves an orphan institution behind.
    - role 'student': individual learner (not attached to any institution).

    Error `detail` strings are stable; the frontend maps them to fields:
      "Phone number already registered", "Email already registered",
      "Invalid phone number", "Invalid email address", "Password too short", ...
    """
    import re
    import secrets
    import string
    from sqlalchemy.exc import IntegrityError
    from app.core.models.institution import Institution
    from app.core.models.branch import Branch

    role = data.get("role", "student")
    # Self-registration may only create a learner or a new center/school owner.
    if role not in ("student", "super_admin"):
        raise HTTPException(status_code=403, detail="This role cannot be self-registered")

    full_name = " ".join(str(data.get("full_name") or "").split())
    password = data.get("password")
    institution_type = str(data.get("institution_type") or "CENTER").upper()
    if institution_type not in ("CENTER", "SCHOOL"):
        raise HTTPException(status_code=400, detail="institution_type must be CENTER or SCHOOL")

    phone = normalize_uz_phone(data.get("phone_number"))
    if not data.get("phone_number"):
        raise HTTPException(status_code=400, detail="Phone number required")
    if not phone:
        raise HTTPException(status_code=400, detail="Invalid phone number")
    if settings.REQUIRE_PHONE_VERIFICATION and not auth_sessions.phone_proof_matches(
            data.get("phone_verification_token"), phone):
        raise HTTPException(status_code=400, detail="Phone number not verified")
    email = _clean_email(data.get("email"))

    # Google sign-up: the verified Google email replaces any typed one, and the
    # password becomes optional (the account can always sign in with Google).
    google_token = data.get("google_token")
    if google_token:
        identity = verify_google_token(google_token)
        email = identity.email.strip().lower()
        if not full_name:
            full_name = f"{identity.first_name} {identity.last_name}".strip()
        if not password:
            password = secrets.token_urlsafe(32)

    if len(full_name) < 2 or len(full_name) > 150:
        raise HTTPException(status_code=400, detail="Full name required")
    if not isinstance(password, str) or len(password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(status_code=400, detail="Password too short")
    if len(password) > 128:
        raise HTTPException(status_code=400, detail="Password too long")

    taken = _taken(db, phone, email)
    if taken["phone"]:
        raise HTTPException(status_code=400, detail="Phone number already registered")
    if taken["email"]:
        raise HTTPException(status_code=400, detail="Email already registered")

    first_name, _, last_name = full_name.partition(" ")

    new_inst = None
    try:
        if role == "super_admin":
            inst_name = " ".join(str(data.get("institution_name") or "").split())
            if len(inst_name) < 2 or len(inst_name) > 200:
                raise HTTPException(status_code=400, detail="Institution name required")
            region = " ".join(str(data.get("region") or "").split())[:120] or None
            try:
                branch_count = int(data.get("branch_count") or 1)
            except (TypeError, ValueError):
                branch_count = 1
            branch_count = max(1, min(branch_count, MAX_BRANCHES_ON_SIGNUP))

            base_subdomain = re.sub(r"[^a-z0-9]", "", inst_name.lower())[:40] or f"inst{int(datetime.utcnow().timestamp())}"
            subdomain, counter = base_subdomain, 1
            while db.query(Institution.id).filter(Institution.subdomain == subdomain).first():
                subdomain = f"{base_subdomain}{counter}"
                counter += 1

            new_inst = Institution(
                name=inst_name,
                brand_name=inst_name,
                subdomain=subdomain,
                institution_type=institution_type,
                address=region,
                contact_phone=phone,
                contact_email=email,
            )
            db.add(new_inst)
            db.flush()  # get new_inst.id without committing

            # Branches the owner asked for; they rename them later in Filiallar.
            for i in range(1, branch_count + 1):
                db.add(Branch(
                    institution_id=new_inst.id,
                    name="Asosiy filial" if i == 1 else f"{i}-filial",
                    address=region,
                    phone_number=phone if i == 1 else None,
                ))

            if institution_type == "SCHOOL":
                _seed_school(db, new_inst.id)

        new_user = User(
            email=email,
            phone_number=phone,
            password_hash=get_password_hash(password),
            first_name=first_name,
            last_name=last_name,
            role=role,
            institution_id=new_inst.id if new_inst else None,
            is_active=True,
            is_super_admin=(role == "super_admin"),
            is_platform_admin=False,
        )

        # Students get a 6-character token so parents can link to them
        if role == "student":
            alphabet = string.ascii_uppercase + string.digits
            while True:
                token = "".join(secrets.choice(alphabet) for _ in range(6))
                if not db.query(User.id).filter(User.student_token == token).first():
                    new_user.student_token = token
                    break

        db.add(new_user)
        db.commit()  # institution + branches + school seed + user, all or nothing
        db.refresh(new_user)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError as e:
        db.rollback()
        msg = str(e.orig).lower() if getattr(e, "orig", None) else str(e).lower()
        logger.warning(f"Registration integrity error: {msg}")
        if "email" in msg:
            raise HTTPException(status_code=400, detail="Email already registered")
        if "phone" in msg:
            raise HTTPException(status_code=400, detail="Phone number already registered")
        raise HTTPException(status_code=500, detail="Registration failed")
    except Exception as e:
        db.rollback()
        logger.exception(f"Registration failed: {e}")
        raise HTTPException(status_code=500, detail="Registration failed")

    logger.info(f"User registered: id={new_user.id} role={role} institution={new_user.institution_id}")
    auth_sessions.record_audit(db, "register", request, user=new_user, role=role)
    return {"message": "User registered successfully", **_token_response(new_user, db, request)}


@router.get("/me")
def read_users_me(current_user: User = Depends(get_current_user)):
    """Get current user details"""
    role_value = current_user.role if isinstance(current_user.role, str) else current_user.role.value

    return {
        "id": current_user.id,
        "email": current_user.email,
        "phone_number": current_user.phone_number,
        "first_name": current_user.first_name,
        "last_name": current_user.last_name,
        "role": role_value,
        "branch_id": current_user.branch_id,
        "institution_id": current_user.institution_id,
        "institution_name": current_user.institution.name if current_user.institution else None,
        "institution_logo": current_user.institution.logo_url if current_user.institution else None,
        "institution_type": current_user.institution.institution_type if current_user.institution else "CENTER",
        "is_super_admin": current_user.is_super_admin,
        "is_platform_admin": current_user.is_platform_admin,
        "is_active": current_user.is_active,
        "student_token": current_user.student_token
    }


@router.get("/me/children")
def get_my_children(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Fetch basic info, attendance, and grades for all children linked to this parent"""
    from app.core.models.parent_student import ParentStudent
    from app.academic.models.attendance import Attendance
    from app.academic.models.grade import Grade
    from app.school.models.academic_year import AcademicYear
    from app.center.models.enrollment import Enrollment
    role_str = getattr(current_user.role, 'value', current_user.role)
    if role_str != "parent":
        raise HTTPException(status_code=403, detail="Only parents can access this endpoint")

    # Get all student links for this parent
    links = db.query(ParentStudent).filter(ParentStudent.parent_id == current_user.id).all()
    
    results = []
    for link in links:
        student = link.student
        if not student:
            continue
            
        # Get active enrollment and current GradeLevel for Schools
        current_grade = "N/A"
        active_year = db.query(AcademicYear).filter(
            AcademicYear.institution_id == student.institution_id,
            AcademicYear.status == "active"
        ).first()
        
        if active_year:
            from app.center.models.enrollment import Enrollment
            enrollment = db.query(Enrollment).filter(
                Enrollment.student_id == student.id,
                Enrollment.academic_year_id == active_year.id,
                Enrollment.status == "active"
            ).first()
            if enrollment and enrollment.grade_level:
                current_grade = enrollment.grade_level.name

        # Get Recent Attendance (last 10 records)
        recent_attendance = db.query(Attendance).filter(
            Attendance.student_id == student.id
        ).order_by(Attendance.date.desc()).limit(10).all()
        
        attendance_summary = []
        for att in recent_attendance:
            attendance_summary.append({
                "date": att.date,
                "status": att.status,
                "group_name": att.group.name if att.group else "N/A"
            })

        # Get Recent Grades (last 10 records)
        recent_grades = db.query(Grade).filter(
            Grade.student_id == student.id
        ).order_by(Grade.date.desc()).limit(10).all()
        
        grade_summary = []
        for g in recent_grades:
            grade_summary.append({
                "date": g.date,
                "value": g.value,
                "weight": g.weight,
                "group_name": g.group.name if g.group else "N/A"
            })

        results.append({
            "id": student.id,
            "first_name": student.first_name,
            "last_name": student.last_name,
            "avatar": student.avatar,
            "relationship": link.relationship_type,
            "current_grade_level": current_grade,
            "attendance": attendance_summary,
            "grades": grade_summary
        })
        
    return results


# ---------------------------------------------------------------------------
# Password Reset — Forgot Password
# ---------------------------------------------------------------------------

@router.post("/forgot-password")
@limiter.limit("3/minute")
def forgot_password(
    request: Request,
    data: ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    """
    Send a password-reset link to the user's email.
    Always returns 200 to prevent user-enumeration attacks.
    """
    from app.utils.email import send_email, password_reset_email
    from app.core.config import settings as app_settings

    login_val = data.login.strip()
    user = (
        db.query(User)
        .filter(_login_filter(login_val))
        .first()
    )

    if user and user.email:
        reset_token = create_access_token(
            data={"sub": str(user.id), "purpose": "password_reset", "pwf": _password_fingerprint(user)},
            expires_delta=timedelta(hours=1),
        )

        # ✅ FIX: Use FRONTEND_URL from settings — not CORS_ORIGINS
        # Development:  FRONTEND_URL=http://localhost:5173  (in .env)
        # Production:   FRONTEND_URL=https://educomfort.uz  (in VPS .env)
        reset_url = app_settings.FRONTEND_URL + "/reset-password?token=" + reset_token

        send_email(
            to=user.email,
            subject="EduComfort — Password Reset",
            html=password_reset_email(reset_url, user.first_name or "User"),
        )
        logger.info(f"Password reset email sent to user_id={user.id}")
        auth_sessions.record_audit(db, "password.reset_requested", request, user=user)
    else:
        logger.warning(f"Password reset requested for unknown login: '{login_val}'")

    return {"message": "If an account with that email exists, a reset link has been sent."}


# ---------------------------------------------------------------------------
# Password Reset — Confirm New Password
# ---------------------------------------------------------------------------

@router.post("/reset-password")
@limiter.limit("5/minute")
def reset_password(
    request: Request,
    data: ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    """Validate the reset token and set a new password."""
    from jose import jwt as jose_jwt

    bad_token = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid or expired reset token",
    )

    try:
        payload = jose_jwt.decode(data.token, SECRET_KEY, algorithms=[ALGORITHM])
        user_id = payload.get("sub")
        purpose = payload.get("purpose")
        if purpose != "password_reset" or not user_id:
            raise bad_token
    except JWTError:
        raise bad_token

    user = db.query(User).filter(User.id == int(user_id)).first()
    # pwf ties the link to the current password, so it stops working once used
    if not user or payload.get("pwf") != _password_fingerprint(user):
        raise bad_token

    if len(data.new_password) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password must be at least 8 characters",
        )

    user.password_hash = get_password_hash(data.new_password)
    db.commit()
    # A new password ends every existing session
    auth_sessions.revoke_all_for_user(db, user.id)
    auth_sessions.record_audit(db, "password.reset", request, user=user)
    logger.info(f"Password reset successful for user_id={user.id}")
    return {"message": "Password updated successfully. You can now log in."}


@router.post("/register-parent")
@limiter.limit("5/minute")
def register_parent(request: Request, data: dict, db: Session = Depends(get_db)):
    """
    Register a PARENT and link them to a STUDENT via student_token.
    """
    from app.core.models.parent_student import ParentStudent
    from app.core.security import get_password_hash

    token = data.get("student_token")
    email = data.get("email")
    phone = data.get("phone_number")
    password = data.get("password")
    full_name = data.get("full_name", "")
    relationship = data.get("relationship", "Parent")

    if not token:
        raise HTTPException(status_code=400, detail="Student Token is required")
    if not phone and not email:
        raise HTTPException(status_code=400, detail="Phone or Email required")
    if not password:
        raise HTTPException(status_code=400, detail="Password required")

    # 1. Find Student
    student = db.query(User).filter(User.student_token == token.upper()).first()
    if not student:
        raise HTTPException(status_code=404, detail="Invalid Student Token. Please check with the school.")

    # 2. Check if Parent exists
    filters = []
    if phone: filters.append(User.phone_number == phone)
    if email: filters.append(User.email == email)
    
    from sqlalchemy import or_
    existing = db.query(User).filter(or_(*filters)).first()
    if existing:
        # If user exists, just ensure they are a parent or allow linking
        # For simplicity in this phase, we require a new account or existing one must be 'parent'
        if existing.role != Role.PARENT:
            raise HTTPException(status_code=400, detail="User already exists with a different role.")
        # Linking to an existing parent account requires that account's password
        if not verify_password(password, existing.password_hash):
            raise HTTPException(status_code=401, detail="Invalid credentials")
        parent = existing
    else:
        # Create new Parent
        parts = full_name.split(" ", 1)
        first_name = parts[0]
        last_name = parts[1] if len(parts) > 1 else ""

        parent = User(
            email=email,
            phone_number=phone,
            password_hash=get_password_hash(password),
            first_name=first_name,
            last_name=last_name,
            role=Role.PARENT,
            institution_id=student.institution_id,
            is_active=True
        )
        db.add(parent)
        db.commit()
        db.refresh(parent)

    # 3. Create Link
    existing_link = db.query(ParentStudent).filter(
        ParentStudent.parent_id == parent.id,
        ParentStudent.student_id == student.id
    ).first()

    if not existing_link:
        new_link = ParentStudent(
            parent_id=parent.id,
            student_id=student.id,
            relationship_type=relationship
        )
        db.add(new_link)
        db.commit()

    return {"message": "Parent account registered and linked successfully"}