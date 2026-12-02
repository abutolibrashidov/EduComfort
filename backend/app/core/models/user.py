from sqlalchemy import (
    Column,
    Integer,
    String,
    ForeignKey,
    Boolean,
    DateTime
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.models.base import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)

    # 🔹 Identity
    first_name = Column(String(100), nullable=False)
    last_name = Column(String(100), nullable=True)

    # 🔹 Contact (PRIMARY LOGIN)
    phone_number = Column(
        String(20),
        unique=True,
        nullable=False,
        index=True
    )

    parent_phone_number = Column(
        String(20),
        nullable=True
    )

    parent_name = Column(
        String(100),
        nullable=True
    )

    parent_telegram_chat_id = Column(
        String(50),
        nullable=True
    )

    address = Column(
        String(255),
        nullable=True
    )

    bio = Column(
        String(500),
        nullable=True
    )

    employee_id = Column(
        String(50),
        nullable=True
    )

    department = Column(
        String(100),
        nullable=True
    )

    status = Column(
        String(20),
        default="active"
    )

    # 🔹 Optional email
    email = Column(
        String(255),
        unique=True,
        nullable=True,
        index=True
    )

    # 🔹 Authentication
    password_hash = Column(String(255), nullable=False)

    # 🔹 Authorization
    # Changed from Enum to String to support lowercase roles in SQLite
    role = Column(
        String(50),
        nullable=False,
        default="student"
    )

    is_super_admin = Column(
        Boolean,
        default=False
    )
    
    is_platform_admin = Column(
        Boolean,
        default=False,
        index=True
    )  # EduComfort staff who can manage all institutions

    # 🔹 User Type Discriminator (Phase 1 Architecture Redesign)
    # Controls which gamification engine is selected and which domain this user belongs to.
    #   'institution' — a student, teacher, staff, or admin within a Learning Center
    #   'individual'  — a self-study learner, not affiliated with any institution
    #   'platform'    — EduComfort platform staff (aligned with is_platform_admin=True)
    # Backfill: all existing users default to 'institution'; platform admins → 'platform'
    # See Alembic Rev 001 + Rev 002 for migration.
    user_type = Column(
        String(20),
        nullable=False,
        default="institution",
        index=True
    )

    # 🔹 Organization
    institution_id = Column(
        Integer,
        ForeignKey("institutions.id", ondelete="CASCADE"),
        nullable=True,  # Nullable for platform admins
        index=True
    )
    
    branch_id = Column(
        Integer,
        ForeignKey("branches.id", ondelete="SET NULL"),
        nullable=True
    )

    institution = relationship("Institution", foreign_keys="User.institution_id")
    branch = relationship("Branch", back_populates="users")

    # 🔹 Subjects a teacher teaches (table defined in app.academic.models.subject)
    subjects = relationship("Subject", secondary="teacher_subjects", lazy="selectin")

    # 🔹 Groups Relationship is defined via backref from Group.students

    # 🔹 Payments Relationship (COMMENTED OUT - uncomment when Payment model exists)
    # payments = relationship("Payment", back_populates="student", cascade="all, delete-orphan")

    # 🔹 Status
    is_active = Column(Boolean, default=True)

    # 🔹 Auditing
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )

    updated_at = Column(
        DateTime(timezone=True),
        onupdate=func.now()
    )

    # 🔹 Billing (Students)
    next_payment_date = Column(DateTime(timezone=True), nullable=True)
    monthly_fee = Column(Integer, default=0) # Storing in UZS, float not strictly needed but matches other places

    # 🔹 Gamification
    xp = Column(Integer, default=0)
    level = Column(Integer, default=1)
    streak_days = Column(Integer, default=0)
    last_activity_date = Column(DateTime(timezone=True), nullable=True)

    # 🔹 Stats
    profile_views = Column(Integer, default=0)
    avatar = Column(String(255), nullable=True)
    
    # 🔹 Parent & Student Relationships
    student_token = Column(String(20), unique=True, index=True, nullable=True)

    # 🔹 Code-only sign-in for learners and teachers (12 digits, shown as "1234567 89012")
    access_code = Column(String(20), unique=True, index=True, nullable=True)

    # From Parent's perspective (a parent has many student links)
    children_links = relationship(
        "app.core.models.parent_student.ParentStudent",
        foreign_keys="[app.core.models.parent_student.ParentStudent.parent_id]",
        backref="parent",
        cascade="all, delete-orphan",
        overlaps="parent"
    )

    # From Student's perspective (a student has many parent links)
    parent_links = relationship(
        "app.core.models.parent_student.ParentStudent",
        foreign_keys="[app.core.models.parent_student.ParentStudent.student_id]",
        backref="student",
        cascade="all, delete-orphan",
        overlaps="parent"
    )
    
    # Relationships
    achievements = relationship("app.engagement.models.achievement.UserAchievement", back_populates="user")

    def __repr__(self):
        return f"<User {self.phone_number} ({self.role})>"