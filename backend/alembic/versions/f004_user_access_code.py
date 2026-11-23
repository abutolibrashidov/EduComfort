"""add users.access_code for code-only sign-in

Revision ID: f004_user_access_code
Revises: f003_waitlist_entries
Create Date: 2026-11-22
"""
from alembic import op
import sqlalchemy as sa

revision = 'f004_user_access_code'
down_revision = 'f003_waitlist_entries'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('access_code', sa.String(length=20), nullable=True))
    op.create_index(op.f('ix_users_access_code'), 'users', ['access_code'], unique=True)


def downgrade():
    op.drop_index(op.f('ix_users_access_code'), table_name='users')
    op.drop_column('users', 'access_code')
