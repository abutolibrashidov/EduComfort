"""teacher_subjects: which subjects a teacher teaches

Revision ID: f006_teacher_subjects
Revises: f005_auth_sessions_audit_phone
Create Date: 2026-12-02
"""
from alembic import op
import sqlalchemy as sa

revision = 'f006_teacher_subjects'
down_revision = 'f005_auth_sessions_audit_phone'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'teacher_subjects',
        sa.Column('teacher_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), primary_key=True),
        sa.Column('subject_id', sa.Integer(), sa.ForeignKey('subjects.id', ondelete='CASCADE'), primary_key=True),
    )


def downgrade():
    op.drop_table('teacher_subjects')
