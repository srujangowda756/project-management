import uuid
from datetime import date
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from model.enum import ProjectRole, Role, TaskStatus
from model.project import Project, ProjectMember
from model.task import Task, TaskComment
from model.user import User
from schema.project import (
    LabelResponse,
    ProjectMemberResponse,
    ProjectSummaryResponse,
    UserSummary,
)
from schema.task import ChecklistItemResponse, TaskResponse

ROLE_RANK: dict[ProjectRole, int] = {
    ProjectRole.viewer: 1,
    ProjectRole.member: 2,
    ProjectRole.admin: 3,
    ProjectRole.owner: 4,
}


def resolve_project_role(project: Project, user: User) -> ProjectRole:
    membership = next((m for m in project.members if m.user_id == user.id), None)
    if user.role == Role.admin:
        if membership is not None and membership.role == ProjectRole.owner:
            return ProjectRole.owner
        return ProjectRole.admin
    if membership is not None:
        return membership.role
    return ProjectRole.member


async def require_project_access(
    db: AsyncSession,
    project_id: uuid.UUID,
    user: User,
    min_role: ProjectRole = ProjectRole.viewer,
) -> tuple[Project, ProjectRole]:
    result = await db.execute(
        select(Project)
        .options(
            selectinload(Project.members).selectinload(ProjectMember.user),
            selectinload(Project.labels),
        )
        .where(Project.id == project_id)
    )
    project = result.scalars().first()
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")

    role = resolve_project_role(project, user)
    if ROLE_RANK[role] < ROLE_RANK[min_role]:
        raise HTTPException(status_code=403, detail="insufficient project permissions")

    return project, role


async def build_project_summaries(
    db: AsyncSession,
    projects: list[Project],
    current_user: User,
) -> list[ProjectSummaryResponse]:
    if not projects:
        return []

    project_ids = [p.id for p in projects]
    today = date.today()

    stats_stmt = (
        select(
            Task.project_id,
            Task.status,
            Task.due_date,
        )
        .where(Task.project_id.in_(project_ids))
    )
    rows = (await db.execute(stats_stmt)).all()

    counts: dict[uuid.UUID, dict[str, int]] = {
        pid: {"total": 0, "done": 0, "overdue": 0} for pid in project_ids
    }
    for pid, status, due_date in rows:
        bucket = counts[pid]
        bucket["total"] += 1
        if status == TaskStatus.done:
            bucket["done"] += 1
        elif due_date is not None and due_date < today:
            bucket["overdue"] += 1

    summaries: list[ProjectSummaryResponse] = []
    for project in projects:
        my_role = resolve_project_role(project, current_user)
        member_count = len(project.members)
        bucket = counts[project.id]
        summaries.append(
            ProjectSummaryResponse(
                id=project.id,
                name=project.name,
                key=project.key,
                description=project.description,
                color=project.color,
                status=project.status,
                due_date=project.due_date,
                created_at=project.created_at,
                updated_at=project.updated_at,
                my_role=my_role,
                member_count=member_count,
                task_count=bucket["total"],
                completed_task_count=bucket["done"],
                overdue_task_count=bucket["overdue"],
                members=[
                    ProjectMemberResponse(
                        id=m.id,
                        user_id=m.user_id,
                        role=m.role,
                        joined_at=m.joined_at,
                        user=UserSummary.model_validate(m.user),
                    )
                    for m in sorted(
                        project.members,
                        key=lambda x: (-ROLE_RANK[x.role], x.joined_at),
                    )
                ],
                labels=[
                    LabelResponse.model_validate(lbl)
                    for lbl in sorted(project.labels, key=lambda l: l.name.lower())
                ],
            )
        )
    return summaries


async def serialize_tasks(
    db: AsyncSession,
    tasks: list[Task],
) -> list[TaskResponse]:
    if not tasks:
        return []

    task_ids = [t.id for t in tasks]
    comment_rows = (
        await db.execute(
            select(TaskComment.task_id, func.count(TaskComment.id))
            .where(TaskComment.task_id.in_(task_ids))
            .group_by(TaskComment.task_id)
        )
    ).all()
    comment_counts = {tid: cnt for tid, cnt in comment_rows}

    responses: list[TaskResponse] = []
    for task in tasks:
        checklist = [
            ChecklistItemResponse.model_validate(item)
            for item in sorted(task.checklist_items, key=lambda i: (i.position, i.created_at))
        ]
        done_count = sum(1 for item in checklist if item.is_completed)
        responses.append(
            TaskResponse(
                id=task.id,
                project_id=task.project_id,
                project_key=task.project.key,
                project_name=task.project.name,
                project_color=task.project.color,
                task_number=task.task_number,
                task_key=f"{task.project.key}-{task.task_number}",
                title=task.title,
                description=task.description,
                status=task.status,
                priority=task.priority,
                position=task.position,
                due_date=task.due_date,
                assignee_id=task.assignee_id,
                assignee_time=task.assignee_time,
                completed_at=task.completed_at,
                creator_id=task.creator_id,
                assignee=(
                    UserSummary.model_validate(task.assignee)
                    if task.assignee is not None
                    else None
                ),
                creator=UserSummary.model_validate(task.creator),
                labels=[
                    LabelResponse.model_validate(lbl)
                    for lbl in sorted(task.labels, key=lambda l: l.name.lower())
                ],
                checklist_items=checklist,
                checklist_total=len(checklist),
                checklist_done=done_count,
                comment_count=comment_counts.get(task.id, 0),
                created_at=task.created_at,
                updated_at=task.updated_at,
            )
        )
    return responses


async def load_task_with_relations(
    db: AsyncSession,
    task_id: uuid.UUID,
    include_comments: bool = False,
) -> Optional[Task]:
    options = [
        selectinload(Task.project),
        selectinload(Task.assignee),
        selectinload(Task.creator),
        selectinload(Task.labels),
        selectinload(Task.checklist_items),
    ]
    if include_comments:
        options.append(selectinload(Task.comments).selectinload(TaskComment.author))

    result = await db.execute(select(Task).options(*options).where(Task.id == task_id))
    return result.scalars().first()
