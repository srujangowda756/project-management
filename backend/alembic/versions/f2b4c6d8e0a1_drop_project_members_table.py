"""drop unused project_members table

Revision ID: f2b4c6d8e0a1
Revises: e1a2b3c4d5e6
Create Date: 2026-12-15 22:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f2b4c6d8e0a1"
down_revision: Union[str, Sequence[str], None] = "e1a2b3c4d5e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Drop project_members table and enum because all company users see every project."""
    op.drop_index("ix_project_members_user_id", table_name="project_members", if_exists=True)
    op.drop_index("ix_project_members_project_id", table_name="project_members", if_exists=True)
    op.drop_table("project_members")
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP TYPE IF EXISTS project_role_enum")


def downgrade() -> None:
    """Recreate project_members table."""
    op.create_table(
        "project_members",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("project_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "role",
            sa.Enum("owner", "admin", "member", "viewer", name="project_role_enum"),
            server_default="member",
            nullable=False,
        ),
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["project_id"], ["projects.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("project_id", "user_id", name="uq_project_member"),
    )
    op.create_index("ix_project_members_project_id", "project_members", ["project_id"])
    op.create_index("ix_project_members_user_id", "project_members", ["user_id"])
