from sqlalchemy import Column, Integer, String, DateTime
from sqlalchemy.sql import func

from app.core.models.base import Base


class WaitlistEntry(Base):
    """Emails collected while individual learner sign-up is not yet open."""
    __tablename__ = "waitlist_entries"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, nullable=False, index=True)
    source = Column(String(50), nullable=False, default="learner")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
