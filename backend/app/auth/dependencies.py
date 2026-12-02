from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session
from typing import Optional

from app.core.dependencies import get_db
from app.core.models.user import User
from app.shared.services.user_service import get_user_by_id
from app.core.security import decode_access_token  # ✅ CRITICAL: Use decode from security.py (uses jose library)

# OAuth2 scheme for token extraction from Authorization header
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")

# Reachable while an institution is blocked for non-payment, so its owner can
# still sign in, see the subscription and pay for it.
BLOCKED_INSTITUTION_ALLOWED_PREFIXES = ("/auth/", "/billing/")


def ensure_institution_active(user: User, db: Session, request: Optional[Request]) -> None:
    """Members of a blocked institution get 402 everywhere except auth and billing."""
    if not user.institution_id or getattr(user, "is_platform_admin", False):
        return
    if request is not None and request.url.path.startswith(BLOCKED_INSTITUTION_ALLOWED_PREFIXES):
        return
    from app.core.models.institution import Institution
    from app.security.permissions import is_platform_owner
    if is_platform_owner(user):
        return
    active = db.query(Institution.is_active).filter(Institution.id == user.institution_id).scalar()
    if active is False:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={"code": "institution_blocked",
                    "message": "Muassasa obunasi to'xtatilgan. Davom etish uchun to'lovni amalga oshiring."},
        )


def get_current_user(
    request: Request,
    token: str = Depends(oauth2_scheme), 
    db: Session = Depends(get_db)
) -> User:
    """
    Dependency to get the current authenticated user from JWT token.
    
    Args:
        token: JWT token from Authorization header
        db: Database session
        
    Returns:
        User: Authenticated user object
        
    Raises:
        HTTPException: If token is invalid or user not found
    """
    
    # Validate token exists
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"}
        )
    
    # Decode and validate token
    try:
        payload = decode_access_token(token)
        
        # Check if decode returned None (invalid token)
        if not payload:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token",
                headers={"WWW-Authenticate": "Bearer"}
            )
            
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token validation failed: {str(e)}",
            headers={"WWW-Authenticate": "Bearer"}
        )
    
    # Extract user ID from token
    user_id = payload.get("sub")

    # Purpose-bound tokens (e.g. password reset links) are not session tokens
    if user_id is None or payload.get("purpose"):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token: missing user identifier",
            headers={"WWW-Authenticate": "Bearer"}
        )
    
    # Convert user_id to integer
    try:
        user_id = int(user_id)
    except (ValueError, TypeError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token: user identifier format error",
            headers={"WWW-Authenticate": "Bearer"}
        )
    
    # Fetch user from database
    user = get_user_by_id(db, user_id)
    
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
            headers={"WWW-Authenticate": "Bearer"}
        )
    
    # Check if user is active
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="AUTH_DEP: User account is inactive"
        )

    ensure_institution_active(user, db, request)
    return user


def get_current_user_optional(
    token: str = Depends(oauth2_scheme), 
    db: Session = Depends(get_db)
) -> Optional[User]:
    """
    Optional version of get_current_user. returns None instead of raising 401.
    """
    if not token:
        return None
        
    try:
        payload = decode_access_token(token)
        if not payload:
            return None
            
        user_id = payload.get("sub")
        if user_id is None or payload.get("purpose"):
            return None
            
        user = get_user_by_id(db, int(user_id))
        return user if user and user.is_active else None
    except Exception:
        return None