import uuid
from datetime import date
from typing import Optional

from fastapi import HTTPException
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from model.enum import Role, TaskPriority, TaskStatus
from model.project import Project
from model.task import Task, TaskChecklistItem, TaskComment
from model.user import User
from schema.project import ProjectSummaryResponse, UserSummary
from schema.task import ChecklistItemResponse, TaskResponse


def task_relation_options(
    include_checklists: bool = False,
    include_comments: bool = False,
) -> list:
    options = [
        joinedload(Task.project),
        joinedload(Task.assignee),
        joinedload(Task.creator),
    ]
    if include_checklists:
        options.append(selectinload(Task.checklist_items))
    if include_comments:
        options.append(selectinload(Task.comments).selectinload(TaskComment.author))
    return options


def task_breakdown_columns():
    status_cols = [
        func.coalesce(func.sum(case((Task.status == st, 1), else_=0)), 0)
        for st in TaskStatus
    ]
    priority_cols = [
        func.coalesce(func.sum(case((Task.priority == pri, 1), else_=0)), 0)
        for pri in TaskPriority
    ]
    return status_cols, priority_cols


def unpack_task_breakdowns(values) -> tuple[dict[str, int], dict[str, int]]:
    n_status = len(TaskStatus)
    status_counts = {
        st.value: int(values[i] or 0) for i, st in enumerate(TaskStatus)
    }
    priority_counts = {
        pri.value: int(values[n_status + i] or 0)
        for i, pri in enumerate(TaskPriority)
    }
    return status_counts, priority_counts


async def require_project_access(
    db: AsyncSession,
    project_id: uuid.UUID,
) -> Project:
    result = await db.execute(select(Project).where(Project.id == project_id))
    project = result.scalars().first()
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    return project


async def build_project_summaries(
    db: AsyncSession,
    projects: list[Project],
    current_user: Optional[User] = None,
) -> list[ProjectSummaryResponse]:
    if not projects:
        return []

    project_ids = [p.id for p in projects]
    today = date.today()

    stats_stmt = (
        select(
            Task.project_id,
            func.count(Task.id).label("total"),
            func.coalesce(
                func.sum(case((Task.status == TaskStatus.done, 1), else_=0)), 0
            ).label("done"),
            func.coalesce(
                func.sum(
                    case(
                        (
                            and_(
                                Task.status != TaskStatus.done,
                                Task.due_date.is_not(None),
                                Task.due_date < today,
                            ),
                            1,
                        ),
                        else_=0,
                    )
                ),
                0,
            ).label("overdue"),
        )
        .where(Task.project_id.in_(project_ids))
    )
    if current_user is not None and current_user.role != Role.admin:
        stats_stmt = stats_stmt.where(
            Task.assignee_id == current_user.id,
            Task.status != TaskStatus.done,
        )
    rows = (await db.execute(stats_stmt.group_by(Task.project_id))).all()

    counts: dict[uuid.UUID, dict[str, int]] = {
        pid: {"total": 0, "done": 0, "overdue": 0} for pid in project_ids
    }
    for pid, total, done, overdue in rows:
        counts[pid] = {
            "total": int(total or 0),
            "done": int(done or 0),
            "overdue": int(overdue or 0),
        }

    summaries: list[ProjectSummaryResponse] = []
    for project in projects:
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
                links=project.links or {},
                created_at=project.created_at,
                updated_at=project.updated_at,
                task_count=bucket["total"],
                completed_task_count=bucket["done"],
                overdue_task_count=bucket["overdue"],
            )
        )
    return summaries


async def serialize_tasks(
    db: AsyncSession,
    tasks: list[Task],
    include_checklists: bool = False,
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
    comment_counts = {tid: int(cnt) for tid, cnt in comment_rows}

    checklist_counts: dict[uuid.UUID, tuple[int, int]] = {}
    if not include_checklists:
        chk_rows = (
            await db.execute(
                select(
                    TaskChecklistItem.task_id,
                    func.count(TaskChecklistItem.id),
                    func.coalesce(
                        func.sum(
                            case((TaskChecklistItem.is_completed.is_(True), 1), else_=0)
                        ),
                        0,
                    ),
                )
                .where(TaskChecklistItem.task_id.in_(task_ids))
                .group_by(TaskChecklistItem.task_id)
            )
        ).all()
        checklist_counts = {
            tid: (int(total or 0), int(done or 0)) for tid, total, done in chk_rows
        }

    responses: list[TaskResponse] = []
    for task in tasks:
        if include_checklists:
            checklist = [
                ChecklistItemResponse.model_validate(item)
                for item in sorted(
                    task.checklist_items, key=lambda i: (i.position, i.created_at)
                )
            ]
            chk_total = len(checklist)
            chk_done = sum(1 for item in checklist if item.is_completed)
        else:
            checklist = []
            chk_total, chk_done = checklist_counts.get(task.id, (0, 0))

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
                checklist_items=checklist,
                checklist_total=chk_total,
                checklist_done=chk_done,
                comment_count=comment_counts.get(task.id, 0),
                created_at=task.created_at,
                updated_at=task.updated_at,
            )
        )
    return responses


async def load_task_with_relations(
    db: AsyncSession,
    task_id: uuid.UUID,
    include_checklists: bool = False,
    include_comments: bool = False,
) -> Optional[Task]:
    options = task_relation_options(
        include_checklists=include_checklists, include_comments=include_comments
    )
    result = await db.execute(select(Task).options(*options).where(Task.id == task_id))
    return result.scalars().first()


def apply_task_search(stmt, q: str, include_project: bool = False):
    """Filter a Task query by title, description, task key/number, or project."""
    term = q.strip()
    if not term:
        return stmt

    pattern = f"%{term}%"
    clauses = [Task.title.ilike(pattern), Task.description.ilike(pattern)]

    numeric_term = term[1:] if term.startswith("#") else term
    if numeric_term.isdigit():
        clauses.append(Task.task_number == int(numeric_term))

    if "-" in term:
        key_part, _, num_part = term.rpartition("-")
        if key_part and num_part.isdigit():
            clauses.append(
                and_(
                    Task.task_number == int(num_part),
                    Task.project.has(Project.key.ilike(key_part)),
                )
            )

    if include_project:
        clauses.append(
            Task.project.has(or_(Project.name.ilike(pattern), Project.key.ilike(pattern)))
        )

    return stmt.where(or_(*clauses))
