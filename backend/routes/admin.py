import uuid
from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import delete, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from common_functions.project_helpers import serialize_tasks
from core.auth import require_role
from core.utlity import hash_password
from database import get_db
from model.audit_log import AuditLog
from model.enum import Role, TaskPriority, TaskStatus
from model.project import Project, ProjectMember
from model.task import Task
from model.user import User
from schema.admin import (
    AdminUserDetailResponse,
    AdminUserProjectSummary,
    AdminUserResponse,
)
from schema.task import TaskResponse
from schema.user import UserRegister

route = APIRouter(prefix="/admin", tags=["admin"])

admin_only = require_role(Role.admin)


async def _build_admin_user_detail(
    db: AsyncSession,
    user: User,
) -> AdminUserDetailResponse:
    """Assemble project and task summaries for a single user."""
    tasks = (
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
                .where(Task.assignee_id == user.id)
                .order_by(Task.due_date.asc().nullslast(), Task.updated_at.desc())
            )
        )
        .scalars()
        .unique()
        .all()
    )
    serialized_tasks = await serialize_tasks(db, list(tasks))

    memberships = (
        (
            await db.execute(
                select(ProjectMember)
                .options(selectinload(ProjectMember.project))
                .where(ProjectMember.user_id == user.id)
            )
        )
        .scalars()
        .all()
    )
    projects_map: dict[uuid.UUID, Project] = {}
    for m in memberships:
        if m.project is not None:
            projects_map[m.project_id] = m.project
    for t in tasks:
        if t.project is not None:
            projects_map[t.project_id] = t.project

    today = date.today()
    open_count = sum(1 for t in serialized_tasks if t.status != TaskStatus.done)
    done_count = sum(1 for t in serialized_tasks if t.status == TaskStatus.done)
    overdue_count = sum(
        1
        for t in serialized_tasks
        if t.status != TaskStatus.done and t.due_date is not None and t.due_date < today
    )

    per_project_counts: dict[uuid.UUID, dict[str, int]] = {
        pid: {"total": 0, "open": 0, "done": 0} for pid in projects_map
    }
    for t in serialized_tasks:
        bucket = per_project_counts.get(t.project_id)
        if bucket is None:
            continue
        bucket["total"] += 1
        if t.status == TaskStatus.done:
            bucket["done"] += 1
        else:
            bucket["open"] += 1

    proj_summaries = [
        AdminUserProjectSummary(
            id=proj.id,
            name=proj.name,
            key=proj.key,
            color=proj.color,
            status=proj.status,
            task_count=per_project_counts[proj.id]["total"],
            open_task_count=per_project_counts[proj.id]["open"],
            completed_task_count=per_project_counts[proj.id]["done"],
        )
        for proj in sorted(projects_map.values(), key=lambda p: p.name.lower())
    ]

    return AdminUserDetailResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        created_at=user.created_at,
        open_task_count=open_count,
        completed_task_count=done_count,
        overdue_task_count=overdue_count,
        projects=proj_summaries,
        tasks=serialized_tasks,
    )


@route.get("/users", response_model=list[AdminUserResponse])
async def list_admin_users(
    q: Optional[str] = Query(default=None, max_length=100),
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(pattern), User.email.ilike(pattern)))
    users = (await db.execute(stmt.order_by(User.name.asc()))).scalars().all()
    return list(users)


@route.get("/users/{user_id}", response_model=AdminUserDetailResponse)
async def get_admin_user(
    user_id: uuid.UUID,
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    target = (
        await db.execute(select(User).where(User.id == user_id))
    ).scalars().first()
    if target is None:
        raise HTTPException(status_code=404, detail="user not found")
    return await _build_admin_user_detail(db, target)


@route.get("/tasks", response_model=list[TaskResponse])
async def list_admin_tasks(
    project_id: Optional[uuid.UUID] = None,
    assignee_id: Optional[uuid.UUID] = None,
    unassigned: bool = False,
    status: Optional[TaskStatus] = None,
    priority: Optional[TaskPriority] = None,
    completion: Optional[str] = Query(default=None, pattern="^(active|completed)$"),
    q: Optional[str] = Query(default=None, max_length=120),
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Task).options(
        selectinload(Task.project),
        selectinload(Task.assignee),
        selectinload(Task.creator),
        selectinload(Task.labels),
        selectinload(Task.checklist_items),
    )
    if project_id is not None:
        stmt = stmt.where(Task.project_id == project_id)
    if unassigned:
        stmt = stmt.where(Task.assignee_id.is_(None))
    elif assignee_id is not None:
        stmt = stmt.where(Task.assignee_id == assignee_id)
    if status is not None:
        stmt = stmt.where(Task.status == status)
    if priority is not None:
        stmt = stmt.where(Task.priority == priority)
    if completion == "active":
        stmt = stmt.where(Task.status != TaskStatus.done)
    elif completion == "completed":
        stmt = stmt.where(Task.status == TaskStatus.done)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Task.title.ilike(pattern), Task.description.ilike(pattern)))

    stmt = stmt.order_by(
        Task.completed_at.desc().nullslast(),
        Task.due_date.asc().nullslast(),
        Task.updated_at.desc(),
    )
    tasks = (await db.execute(stmt)).scalars().unique().all()
    return await serialize_tasks(db, list(tasks))


@route.post("/add-new-user", status_code=201, response_model=AdminUserResponse)
async def add_new_user(
    data: UserRegister,
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    new_user = User(
        name=data.name,
        email=data.email,
        password_hash=await hash_password(data.password),
        role=data.role,
    )
    try:
        db.add(new_user)
        await db.flush()
        db.add(AuditLog(actor_id=actor.id, target_id=new_user.id, action="add_user"))
        await db.commit()
        await db.refresh(new_user)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="email already registered")
    return new_user


@route.post("/remove-user", status_code=200)
async def remove_user(
    id: uuid.UUID,
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    if id == actor.id:
        raise HTTPException(status_code=400, detail="cannot remove yourself")
    await db.execute(
        delete(AuditLog).where(or_(AuditLog.actor_id == id, AuditLog.target_id == id))
    )
    result = await db.execute(delete(User).where(User.id == id))
    if result.rowcount == 0:
        await db.rollback()
        raise HTTPException(status_code=404, detail="user not found")
    await db.commit()
    return {"detail": "user removed", "id": str(id)}
