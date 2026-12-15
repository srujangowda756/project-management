"""add scale indexes for projects and tasks

Revision ID: d9f3e2a1b408
Revises: c8d1a4b2e910
Create Date: 2026-12-15 21:40:00.000000

"""
from typing import Sequence, Union

from alembic import op


revision: str = "d9f3e2a1b408"
down_revision: Union[str, Sequence[str], None] = "c8d1a4b2e910"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create indexes to support large project and task volumes."""
    op.create_index("ix_projects_name", "projects", ["name"], if_not_exists=True)
    op.create_index("ix_projects_key", "projects", ["key"], if_not_exists=True)
    op.create_index("ix_projects_status", "projects", ["status"], if_not_exists=True)
    op.create_index("ix_projects_updated_at", "projects", ["updated_at"], if_not_exists=True)
    op.create_index(
        "ix_projects_status_updated",
        "projects",
        ["status", "updated_at"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_tasks_project_status_due",
        "tasks",
        ["project_id", "status", "due_date"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_tasks_project_pos_created",
        "tasks",
        ["project_id", "position", "created_at"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_tasks_assignee_status_due",
        "tasks",
        ["assignee_id", "status", "due_date"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_tasks_completed_due_updated",
        "tasks",
        ["completed_at", "due_date", "updated_at"],
        if_not_exists=True,
    )


def downgrade() -> None:
    """Drop scale indexes."""
    op.drop_index("ix_tasks_completed_due_updated", table_name="tasks", if_exists=True)
    op.drop_index("ix_tasks_assignee_status_due", table_name="tasks", if_exists=True)
    op.drop_index("ix_tasks_project_pos_created", table_name="tasks", if_exists=True)
    op.drop_index("ix_tasks_project_status_due", table_name="tasks", if_exists=True)
    op.drop_index("ix_projects_status_updated", table_name="projects", if_exists=True)
    op.drop_index("ix_projects_updated_at", table_name="projects", if_exists=True)
    op.drop_index("ix_projects_status", table_name="projects", if_exists=True)
    op.drop_index("ix_projects_key", table_name="projects", if_exists=True)
    op.drop_index("ix_projects_name", table_name="projects", if_exists=True)
