import uuid
from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from common_functions.project_helpers import (
    build_project_summaries,
    require_project_access,
    serialize_tasks,
)
from core.auth import get_current_user
from database import get_db
from model.enum import ProjectRole, ProjectStatus, TaskPriority, TaskStatus
from model.project import Label, Project, ProjectMember
from model.task import Task
from model.user import User
from schema.project import (
    LabelCreate,
    LabelResponse,
    LabelUpdate,
    ProjectCreate,
    ProjectMemberCreate,
    ProjectMemberResponse,
    ProjectMemberUpdate,
    ProjectSummaryResponse,
    ProjectUpdate,
    UserSummary,
    derive_project_key,
)
from schema.task import DashboardSummaryResponse

route = APIRouter(prefix="/projects", tags=["projects"])


@route.get("/users/search", response_model=list[UserSummary])
async def search_users(
    q: str = Query(default="", max_length=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User).where(User.is_blocked.is_(False))
    term = q.strip()
    if term:
        pattern = f"%{term}%"
        stmt = stmt.where(or_(User.name.ilike(pattern), User.email.ilike(pattern)))
    stmt = stmt.order_by(User.name.asc()).limit(15)
    users = (await db.execute(stmt)).scalars().all()
    return [UserSummary.model_validate(u) for u in users]


@route.get("/dashboard", response_model=DashboardSummaryResponse)
async def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    projects_stmt = (
        select(Project)
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .options(
            selectinload(Project.members).selectinload(ProjectMember.user),
            selectinload(Project.labels),
        )
        .where(ProjectMember.user_id == current_user.id)
        .order_by(Project.updated_at.desc())
    )
    projects = (await db.execute(projects_stmt)).scalars().unique().all()
    summaries = await build_project_summaries(db, list(projects), current_user.id)

    project_ids = [p.id for p in projects]
    today = date.today()
    soon_cutoff = today + timedelta(days=7)

    tasks_by_status = {s.value: 0 for s in TaskStatus}
    tasks_by_priority = {p.value: 0 for p in TaskPriority}
    total_tasks = 0
    my_open_tasks = 0
    overdue_tasks = 0
    due_soon_tasks = 0
    completed_tasks = 0
    my_tasks_models: list[Task] = []

    if project_ids:
        all_tasks = (
            (
                await db.execute(
                    select(Task)
                    .options(
                        selectinload(Task.project),
                        selectinload(Task.assignee),
                        selectinload(Task.creator),
                        selectinload(Task.labels),
                        selectinload(Task.checklist_items),
                    )
                    .where(Task.project_id.in_(project_ids))
                    .order_by(Task.due_date.asc().nullslast(), Task.updated_at.desc())
                )
            )
            .scalars()
            .unique()
            .all()
        )
        total_tasks = len(all_tasks)
        for t in all_tasks:
            tasks_by_status[t.status.value] += 1
            tasks_by_priority[t.priority.value] += 1
            if t.status == TaskStatus.done:
                completed_tasks += 1
            else:
                if t.assignee_id == current_user.id:
                    my_open_tasks += 1
                if t.due_date is not None:
                    if t.due_date < today:
                        overdue_tasks += 1
                    elif t.due_date <= soon_cutoff:
                        due_soon_tasks += 1
            if t.assignee_id == current_user.id and t.status != TaskStatus.done:
                my_tasks_models.append(t)

    serialized_my_tasks = await serialize_tasks(db, my_tasks_models[:20])

    return DashboardSummaryResponse(
        total_projects=len(summaries),
        active_projects=sum(1 for p in summaries if p.status == ProjectStatus.active),
        personal_projects=sum(1 for p in summaries if p.is_personal),
        team_projects=sum(1 for p in summaries if not p.is_personal),
        total_tasks=total_tasks,
        my_open_tasks=my_open_tasks,
        overdue_tasks=overdue_tasks,
        due_soon_tasks=due_soon_tasks,
        completed_tasks=completed_tasks,
        tasks_by_status=tasks_by_status,
        tasks_by_priority=tasks_by_priority,
        my_tasks=serialized_my_tasks,
        recent_projects=summaries[:8],
    )


@route.get("", response_model=list[ProjectSummaryResponse])
async def list_projects(
    status: Optional[ProjectStatus] = None,
    scope: Optional[str] = Query(default=None, pattern="^(personal|team)$"),
    q: Optional[str] = Query(default=None, max_length=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Project)
        .join(ProjectMember, ProjectMember.project_id == Project.id)
        .options(
            selectinload(Project.members).selectinload(ProjectMember.user),
            selectinload(Project.labels),
        )
        .where(ProjectMember.user_id == current_user.id)
    )
    if status is not None:
        stmt = stmt.where(Project.status == status)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Project.name.ilike(pattern), Project.key.ilike(pattern)))
    stmt = stmt.order_by(Project.updated_at.desc())

    projects = (await db.execute(stmt)).scalars().unique().all()
    summaries = await build_project_summaries(db, list(projects), current_user.id)

    if scope == "personal":
        summaries = [s for s in summaries if s.is_personal]
    elif scope == "team":
        summaries = [s for s in summaries if not s.is_personal]
    return summaries


@route.post("", status_code=201, response_model=ProjectSummaryResponse)
async def create_project(
    data: ProjectCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project_key = data.key or derive_project_key(data.name)
    project = Project(
        name=data.name,
        key=project_key,
        description=data.description,
        color=data.color,
        status=data.status,
        owner_id=current_user.id,
        due_date=data.due_date,
    )
    db.add(project)
    await db.flush()

    membership = ProjectMember(
        project_id=project.id,
        user_id=current_user.id,
        role=ProjectRole.owner,
    )
    db.add(membership)
    await db.commit()

    loaded_project, _ = await require_project_access(db, project.id, current_user)
    summaries = await build_project_summaries(db, [loaded_project], current_user.id)
    return summaries[0]


@route.get("/{project_id}", response_model=ProjectSummaryResponse)
async def get_project(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project, _ = await require_project_access(db, project_id, current_user)
    summaries = await build_project_summaries(db, [project], current_user.id)
    return summaries[0]


@route.patch("/{project_id}", response_model=ProjectSummaryResponse)
async def update_project(
    project_id: uuid.UUID,
    data: ProjectUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project, _ = await require_project_access(
        db, project_id, current_user, min_role=ProjectRole.admin
    )
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(project, field, value)
    await db.commit()

    loaded_project, _ = await require_project_access(db, project_id, current_user)
    summaries = await build_project_summaries(db, [loaded_project], current_user.id)
    return summaries[0]


@route.delete("/{project_id}", status_code=204)
async def delete_project(
    project_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project, _ = await require_project_access(
        db, project_id, current_user, min_role=ProjectRole.owner
    )
    await db.delete(project)
    await db.commit()


@route.post("/{project_id}/members", status_code=201, response_model=ProjectMemberResponse)
async def add_project_member(
    project_id: uuid.UUID,
    data: ProjectMemberCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if data.user_id is None and data.email is None:
        raise HTTPException(status_code=422, detail="user_id or email is required")

    project, _ = await require_project_access(
        db, project_id, current_user, min_role=ProjectRole.admin
    )

    stmt = select(User)
    if data.user_id is not None:
        stmt = stmt.where(User.id == data.user_id)
    else:
        stmt = stmt.where(User.email == data.email)

    target_user = (await db.execute(stmt)).scalars().first()
    if target_user is None or target_user.is_blocked:
        raise HTTPException(status_code=404, detail="user not found")

    if any(m.user_id == target_user.id for m in project.members):
        raise HTTPException(status_code=400, detail="user is already a project member")

    member = ProjectMember(
        project_id=project.id,
        user_id=target_user.id,
        role=data.role,
    )
    db.add(member)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="user is already a project member")

    await db.refresh(member)
    return ProjectMemberResponse(
        id=member.id,
        user_id=member.user_id,
        role=member.role,
        joined_at=member.joined_at,
        user=UserSummary.model_validate(target_user),
    )


@route.patch(
    "/{project_id}/members/{member_user_id}",
    response_model=ProjectMemberResponse,
)
async def update_project_member(
    project_id: uuid.UUID,
    member_user_id: uuid.UUID,
    data: ProjectMemberUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project, _ = await require_project_access(
        db, project_id, current_user, min_role=ProjectRole.admin
    )
    target = next((m for m in project.members if m.user_id == member_user_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="member not found")
    if target.role == ProjectRole.owner:
        raise HTTPException(status_code=400, detail="cannot change project owner role")

    target.role = data.role
    await db.commit()
    await db.refresh(target)
    return ProjectMemberResponse(
        id=target.id,
        user_id=target.user_id,
        role=target.role,
        joined_at=target.joined_at,
        user=UserSummary.model_validate(target.user),
    )


@route.delete("/{project_id}/members/{member_user_id}", status_code=204)
async def remove_project_member(
    project_id: uuid.UUID,
    member_user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    min_role = (
        ProjectRole.viewer
        if member_user_id == current_user.id
        else ProjectRole.admin
    )
    project, _ = await require_project_access(
        db, project_id, current_user, min_role=min_role
    )
    target = next((m for m in project.members if m.user_id == member_user_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="member not found")
    if target.role == ProjectRole.owner:
        raise HTTPException(status_code=400, detail="cannot remove project owner")

    await db.delete(target)
    await db.commit()


@route.post("/{project_id}/labels", status_code=201, response_model=LabelResponse)
async def create_label(
    project_id: uuid.UUID,
    data: LabelCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project, _ = await require_project_access(
        db, project_id, current_user, min_role=ProjectRole.member
    )
    label = Label(project_id=project.id, name=data.name, color=data.color)
    db.add(label)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="label already exists in project")
    await db.refresh(label)
    return LabelResponse.model_validate(label)


@route.patch("/{project_id}/labels/{label_id}", response_model=LabelResponse)
async def update_label(
    project_id: uuid.UUID,
    label_id: uuid.UUID,
    data: LabelUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project, _ = await require_project_access(
        db, project_id, current_user, min_role=ProjectRole.member
    )
    label = next((l for l in project.labels if l.id == label_id), None)
    if label is None:
        raise HTTPException(status_code=404, detail="label not found")

    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(label, field, value)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="label name already exists")
    await db.refresh(label)
    return LabelResponse.model_validate(label)


@route.delete("/{project_id}/labels/{label_id}", status_code=204)
async def delete_label(
    project_id: uuid.UUID,
    label_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project, _ = await require_project_access(
        db, project_id, current_user, min_role=ProjectRole.member
    )
    label = next((l for l in project.labels if l.id == label_id), None)
    if label is None:
        raise HTTPException(status_code=404, detail="label not found")
    await db.delete(label)
    await db.commit()
