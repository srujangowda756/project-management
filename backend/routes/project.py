import uuid
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from common_functions.activity_helpers import log_activity
from common_functions.project_helpers import (
    build_project_summaries,
    require_project_access,
    serialize_tasks,
    task_breakdown_columns,
    task_relation_options,
    unpack_task_breakdowns,
)
from core.auth import get_current_user, require_role
from database import get_db
from model.enum import ProjectStatus, Role, TaskStatus
from model.project import Project
from model.task import Task
from model.user import User
from schema.project import (
    ProjectCreate,
    ProjectSummaryResponse,
    ProjectUpdate,
    UserSummary,
    derive_project_key,
)
from schema.task import DashboardSummaryResponse, ProjectOverviewResponse

route = APIRouter(prefix="/projects", tags=["projects"])


@route.get("/users/search", response_model=list[UserSummary])
async def search_users(
    q: str = Query(default="", max_length=100),
    limit: int = Query(default=100, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User)
    term = q.strip()
    if term:
        pattern = f"%{term}%"
        stmt = stmt.where(or_(User.name.ilike(pattern), User.email.ilike(pattern)))
    stmt = stmt.order_by(User.name.asc()).limit(limit)
    users = (await db.execute(stmt)).scalars().all()
    return [UserSummary.model_validate(u) for u in users]


@route.get("/dashboard", response_model=DashboardSummaryResponse)
async def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    projects = (
        await db.execute(
            select(Project).order_by(Project.updated_at.desc()).limit(8)
        )
    ).scalars().all()
    summaries = await build_project_summaries(db, list(projects), current_user)

    proj_counts = (
        await db.execute(
            select(
                func.count(Project.id),
                func.coalesce(
                    func.sum(case((Project.status == ProjectStatus.active, 1), else_=0)),
                    0,
                ),
            )
        )
    ).one()
    total_projects = int(proj_counts[0] or 0)
    active_projects = int(proj_counts[1] or 0)

    today = date.today()
    soon_cutoff = today + timedelta(days=7)

    status_cols, priority_cols = task_breakdown_columns()
    agg_stmt = select(
        func.count(Task.id),
        func.coalesce(
            func.sum(case((Task.status == TaskStatus.done, 1), else_=0)), 0
        ),
        func.coalesce(
            func.sum(
                case(
                    (
                        and_(
                            Task.status != TaskStatus.done,
                            Task.assignee_id == current_user.id,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
            0,
        ),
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
        ),
        func.coalesce(
            func.sum(
                case(
                    (
                        and_(
                            Task.status != TaskStatus.done,
                            Task.due_date.is_not(None),
                            Task.due_date >= today,
                            Task.due_date <= soon_cutoff,
                        ),
                        1,
                    ),
                    else_=0,
                )
            ),
            0,
        ),
        *status_cols,
        *priority_cols,
    )
    if current_user.role != Role.admin:
        agg_stmt = agg_stmt.where(
            Task.assignee_id == current_user.id,
            Task.status != TaskStatus.done,
        )

    agg_row = (await db.execute(agg_stmt)).one()
    total_tasks, completed_tasks, my_open_tasks, overdue_tasks, due_soon_tasks = (
        int(agg_row[0] or 0),
        int(agg_row[1] or 0),
        int(agg_row[2] or 0),
        int(agg_row[3] or 0),
        int(agg_row[4] or 0),
    )
    tasks_by_status, tasks_by_priority = unpack_task_breakdowns(agg_row[5:])

    my_tasks_models = (
        await db.execute(
            select(Task)
            .options(*task_relation_options())
            .where(
                Task.assignee_id == current_user.id,
                Task.status != TaskStatus.done,
            )
            .order_by(Task.due_date.asc().nullslast(), Task.updated_at.desc())
            .limit(15)
        )
    ).scalars().all()
    serialized_my_tasks = await serialize_tasks(db, list(my_tasks_models))

    return DashboardSummaryResponse(
        total_projects=total_projects,
        active_projects=active_projects,
        total_tasks=total_tasks,
        my_open_tasks=my_open_tasks,
        overdue_tasks=overdue_tasks,
        due_soon_tasks=due_soon_tasks,
        completed_tasks=completed_tasks,
        tasks_by_status=tasks_by_status,
        tasks_by_priority=tasks_by_priority,
        my_tasks=serialized_my_tasks,
        recent_projects=summaries,
    )


@route.get("", response_model=list[ProjectSummaryResponse])
async def list_projects(
    status: Optional[ProjectStatus] = None,
    q: Optional[str] = Query(default=None, max_length=100),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Project)
    if status is not None:
        stmt = stmt.where(Project.status == status)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Project.name.ilike(pattern), Project.key.ilike(pattern)))
    stmt = stmt.order_by(Project.updated_at.desc()).offset(offset).limit(limit)

    projects = (await db.execute(stmt)).scalars().all()
    return await build_project_summaries(db, list(projects), current_user)


@route.get("/{project_id}/overview", response_model=ProjectOverviewResponse)
async def get_project_overview(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(db, project_id)
    summary = (await build_project_summaries(db, [project], current_user))[0]

    proj_scope = [Task.project_id == project_id]
    if current_user.role != Role.admin:
        proj_scope.extend(
            [Task.assignee_id == current_user.id, Task.status != TaskStatus.done]
        )

    status_cols, priority_cols = task_breakdown_columns()
    breakdown_row = (
        await db.execute(select(*status_cols, *priority_cols).where(*proj_scope))
    ).one()
    tasks_by_status, tasks_by_priority = unpack_task_breakdowns(breakdown_row)

    upcoming_stmt = (
        select(Task)
        .options(*task_relation_options())
        .where(
            Task.project_id == project_id,
            Task.status != TaskStatus.done,
        )
    )
    if current_user.role != Role.admin:
        upcoming_stmt = upcoming_stmt.where(Task.assignee_id == current_user.id)
    upcoming_models = (
        await db.execute(
            upcoming_stmt.order_by(
                Task.due_date.asc().nullslast(), Task.updated_at.desc()
            ).limit(8)
        )
    ).scalars().all()
    upcoming_tasks = await serialize_tasks(db, list(upcoming_models))

    recent_completed: list = []
    if current_user.role == Role.admin:
        done_models = (
            await db.execute(
                select(Task)
                .options(*task_relation_options())
                .where(
                    Task.project_id == project_id,
                    Task.status == TaskStatus.done,
                )
                .order_by(Task.completed_at.desc().nullslast())
                .limit(5)
            )
        ).scalars().all()
        recent_completed = await serialize_tasks(db, list(done_models))

    return ProjectOverviewResponse(
        project=summary,
        tasks_by_status=tasks_by_status,
        tasks_by_priority=tasks_by_priority,
        upcoming_tasks=upcoming_tasks,
        recent_completed_tasks=recent_completed,
    )


@route.post("", status_code=201, response_model=ProjectSummaryResponse)
async def create_project(
    data: ProjectCreate,
    current_user: User = Depends(require_role(Role.admin)),
    db: AsyncSession = Depends(get_db),
):
    project_key = data.key or derive_project_key(data.name)
    project_id = uuid.uuid4()
    project = Project(
        id=project_id,
        name=data.name,
        key=project_key,
        description=data.description,
        color=data.color,
        status=data.status,
        due_date=data.due_date,
        links=data.links,
    )
    db.add(project)
    log_activity(
        db,
        user_id=current_user.id,
        action="project_created",
        entity_type="project",
        entity_id=project_id,
        entity_key=project_key,
        summary=f"Created project {project_key} ({data.name})",
    )
    await db.commit()

    loaded_project = await require_project_access(db, project.id)
    summaries = await build_project_summaries(db, [loaded_project], current_user)
    return summaries[0]


@route.get("/{project_id}", response_model=ProjectSummaryResponse)
async def get_project(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(db, project_id)
    summaries = await build_project_summaries(db, [project], current_user)
    return summaries[0]


@route.patch("/{project_id}", response_model=ProjectSummaryResponse)
async def update_project(
    project_id: uuid.UUID,
    data: ProjectUpdate,
    current_user: User = Depends(require_role(Role.admin)),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(db, project_id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(project, field, value)
    log_activity(
        db,
        user_id=current_user.id,
        action="project_updated",
        entity_type="project",
        entity_id=project.id,
        entity_key=project.key,
        summary=f"Updated project {project.key} ({project.name})",
    )
    await db.commit()

    loaded_project = await require_project_access(db, project_id)
    summaries = await build_project_summaries(db, [loaded_project], current_user)
    return summaries[0]


@route.delete("/{project_id}", status_code=204)
async def delete_project(
    project_id: uuid.UUID,
    current_user: User = Depends(require_role(Role.admin)),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(db, project_id)
    log_activity(
        db,
        user_id=current_user.id,
        action="project_deleted",
        entity_type="project",
        entity_id=project.id,
        entity_key=project.key,
        summary=f"Deleted project {project.key} ({project.name})",
    )
    await db.delete(project)
    await db.commit()
