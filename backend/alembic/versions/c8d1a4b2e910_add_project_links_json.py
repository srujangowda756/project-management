"""convert project links column to json

Revision ID: c8d1a4b2e910
Revises: ee0683bb5896
Create Date: 2026-12-15 21:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "c8d1a4b2e910"
down_revision: Union[str, Sequence[str], None] = "ee0683bb5896"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("projects", schema=None) as batch_op:
        batch_op.alter_column(
            "links",
            existing_type=sa.String(length=255),
            type_=sa.JSON(),
            existing_nullable=True,
            postgresql_using="CASE WHEN links IS NULL OR links = '' OR links = '{}' THEN '{}'::json ELSE links::json END",
        )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("projects", schema=None) as batch_op:
        batch_op.alter_column(
            "links",
            existing_type=sa.JSON(),
            type_=sa.String(length=255),
            existing_nullable=True,
            postgresql_using="links::text",
        )
