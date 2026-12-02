from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, aliased

from app.auth.dependencies import get_current_user
from app.core.database import get_db
from app.core.models.auth_records import AuditLog
from app.core.models.user import User
from app.security.permissions import is_admin_or_higher, is_platform_owner

router = APIRouter(prefix="/admin/audit-logs", tags=["Audit Log"])


def _name(user: Optional[User]) -> Optional[str]:
    if not user:
        return None
    full = " ".join(p for p in (user.first_name, user.last_name) if p).strip()
    return full or user.phone_number or user.email


@router.get("")
def list_audit_logs(
    action: Optional[str] = Query(None, description="Exact action, or a prefix ending in '.' such as 'login.'"),
    user_id: Optional[int] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Security events of the caller's institution, newest first (platform owner: every institution)."""
    if not (is_platform_owner(current_user) or is_admin_or_higher(current_user)):
        raise HTTPException(status_code=403, detail="Only administrators can view the audit log")

    Subject, Actor = aliased(User), aliased(User)
    query = (
        db.query(AuditLog, Subject, Actor)
        .outerjoin(Subject, Subject.id == AuditLog.user_id)
        .outerjoin(Actor, Actor.id == AuditLog.actor_id)
    )
    if not is_platform_owner(current_user):
        query = query.filter(AuditLog.institution_id == current_user.institution_id)
    if action:
        query = query.filter(AuditLog.action.startswith(action) if action.endswith(".") else AuditLog.action == action)
    if user_id:
        query = query.filter(AuditLog.user_id == user_id)

    total = query.count()
    rows = (
        query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset((page - 1) * page_size).limit(page_size).all()
    )
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": log.id,
                "action": log.action,
                "created_at": log.created_at,
                "user_id": log.user_id,
                "user_name": _name(subject),
                "user_role": subject.role if subject else None,
                "actor_id": log.actor_id,
                "actor_name": _name(actor),
                "ip": log.ip,
                "user_agent": log.user_agent,
                "details": log.details,
            }
            for log, subject, actor in rows
        ],
    }
