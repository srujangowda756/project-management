import uuid
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from common_functions.project_helpers import (
    load_task_with_relations,
    require_project_access,
    serialize_tasks,
)
from core.auth import get_current_user
from database import get_db
from model.enum import ProjectRole, Role, TaskPriority, TaskStatus
from model.project import Label, Project
from model.task import Task, TaskChecklistItem, TaskComment
from model.user import User
from schema.project import UserSummary
from schema.task import (
    ChecklistItemCreate,
    ChecklistItemResponse,
    ChecklistItemUpdate,
    CommentCreate,
    CommentResponse,
    TaskCreate,
    TaskDetailResponse,
    TaskMove,
    TaskResponse,
    TaskUpdate,
)

route = APIRouter(tags=["tasks"])


def _require_admin(user: User, detail: str) -> None:
    if user.role != Role.admin:
        raise HTTPException(status_code=403, detail=detail)


def _apply_status_transition(task: Task, new_status: TaskStatus) -> None:
    if new_status == TaskStatus.done:
        if task.status != TaskStatus.done or task.completed_at is None:
            task.completed_at = datetime.now(tz=timezone.utc)
    else:
        task.completed_at = None
    task.status = new_status


async def _validate_assignee_and_labels(
    db: AsyncSession,
    project: Project,
    assignee_id: Optional[uuid.UUID],
    label_ids: Optional[list[uuid.UUID]],
) -> Optional[list[Label]]:
    if assignee_id is not None:
        assignee = (
            await db.execute(select(User.id).where(User.id == assignee_id))
        ).scalar_one_or_none()
        if assignee is None:
            raise HTTPException(
                status_code=400, detail="assignee user not found"
            )

    if label_ids is None:
        return None
    if not label_ids:
        return []

    project_labels = {lbl.id: lbl for lbl in project.labels}
    resolved: list[Label] = []
    for lid in dict.fromkeys(label_ids):
        lbl = project_labels.get(lid)
        if lbl is None:
            raise HTTPException(
                status_code=400, detail="one or more labels do not belong to project"
            )
        resolved.append(lbl)
    return resolved


async def _load_task_for_member(
    db: AsyncSession,
    task_id: uuid.UUID,
    user: User,
    min_role: ProjectRole = ProjectRole.viewer,
    include_comments: bool = False,
) -> tuple[Task, Project, ProjectRole]:
    task = await load_task_with_relations(db, task_id, include_comments=include_comments)
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    project, role = await require_project_access(
        db, task.project_id, user, min_role=min_role
    )
    return task, project, role


@route.get("/tasks/my", response_model=list[TaskResponse])
async def list_my_tasks(
    status: Optional[TaskStatus] = None,
    priority: Optional[TaskPriority] = None,
    overdue: Optional[bool] = None,
    q: Optional[str] = Query(default=None, max_length=120),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Task)
        .options(
            selectinload(Task.project),
            selectinload(Task.assignee),
            selectinload(Task.creator),
            selectinload(Task.labels),
            selectinload(Task.checklist_items),
        )
        .where(Task.assignee_id == current_user.id)
    )
    if status is not None:
        stmt = stmt.where(Task.status == status)
    if current_user.role != Role.admin:
        stmt = stmt.where(Task.status != TaskStatus.done)
    if priority is not None:
        stmt = stmt.where(Task.priority == priority)
    if overdue is True:
        stmt = stmt.where(
            Task.due_date.is_not(None),
            Task.due_date < date.today(),
            Task.status != TaskStatus.done,
        )
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Task.title.ilike(pattern), Task.description.ilike(pattern)))

    stmt = stmt.order_by(Task.due_date.asc().nullslast(), Task.updated_at.desc())
    tasks = (await db.execute(stmt)).scalars().unique().all()
    return await serialize_tasks(db, list(tasks))


@route.get("/projects/{project_id}/tasks", response_model=list[TaskResponse])
async def list_project_tasks(
    project_id: uuid.UUID,
    status: Optional[TaskStatus] = None,
    priority: Optional[TaskPriority] = None,
    assignee_id: Optional[uuid.UUID] = None,
    unassigned: bool = False,
    label_id: Optional[uuid.UUID] = None,
    overdue: bool = False,
    q: Optional[str] = Query(default=None, max_length=120),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_project_access(db, project_id, current_user)

    stmt = (
        select(Task)
        .options(
            selectinload(Task.project),
            selectinload(Task.assignee),
            selectinload(Task.creator),
            selectinload(Task.labels),
            selectinload(Task.checklist_items),
        )
        .where(Task.project_id == project_id)
    )
    if status is not None:
        stmt = stmt.where(Task.status == status)
    if current_user.role != Role.admin:
        stmt = stmt.where(Task.status != TaskStatus.done)
    if priority is not None:
        stmt = stmt.where(Task.priority == priority)
    if unassigned:
        stmt = stmt.where(Task.assignee_id.is_(None))
    elif assignee_id is not None:
        stmt = stmt.where(Task.assignee_id == assignee_id)
    if label_id is not None:
        stmt = stmt.where(Task.labels.any(Label.id == label_id))
    if overdue:
        stmt = stmt.where(
            Task.due_date.is_not(None),
            Task.due_date < date.today(),
            Task.status != TaskStatus.done,
        )
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Task.title.ilike(pattern), Task.description.ilike(pattern)))

    stmt = stmt.order_by(Task.position.asc(), Task.created_at.asc())
    tasks = (await db.execute(stmt)).scalars().unique().all()
    return await serialize_tasks(db, list(tasks))


@route.post("/projects/{project_id}/tasks", status_code=201, response_model=TaskResponse)
async def create_task(
    project_id: uuid.UUID,
    data: TaskCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _require_admin(current_user, "only admins can create tasks")
    project, _ = await require_project_access(
        db, project_id, current_user, min_role=ProjectRole.member
    )
    resolved_labels = await _validate_assignee_and_labels(
        db, project, data.assignee_id, data.label_ids
    )

    max_pos = (
        await db.execute(
            select(func.coalesce(func.max(Task.position), -1)).where(
                Task.project_id == project_id,
                Task.status == data.status,
            )
        )
    ).scalar_one()

    max_num = (
        await db.execute(
            select(func.coalesce(func.max(Task.task_number), 0)).where(
                Task.project_id == project_id,
            )
        )
    ).scalar_one()

    now = datetime.now(tz=timezone.utc)
    project.updated_at = now
    task = Task(
        project_id=project.id,
        task_number=max_num + 1,
        title=data.title,
        description=data.description,
        status=data.status,
        priority=data.priority,
        position=max_pos + 1,
        due_date=data.due_date,
        assignee_id=data.assignee_id,
        assignee_time=now if data.assignee_id is not None else None,
        completed_at=now if data.status == TaskStatus.done else None,
        creator_id=current_user.id,
        labels=resolved_labels or [],
    )
    db.add(task)
    await db.commit()

    loaded = await load_task_with_relations(db, task.id)
    assert loaded is not None
    return (await serialize_tasks(db, [loaded]))[0]


@route.get("/tasks/{task_id}", response_model=TaskDetailResponse)
async def get_task(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task, _, _ = await _load_task_for_member(
        db, task_id, current_user, include_comments=True
    )
    if task.status == TaskStatus.done and current_user.role != Role.admin:
        raise HTTPException(status_code=404, detail="task not found")
    base = (await serialize_tasks(db, [task]))[0]
    comments = [
        CommentResponse(
            id=c.id,
            task_id=c.task_id,
            author_id=c.author_id,
            content=c.content,
            created_at=c.created_at,
            updated_at=c.updated_at,
            author=UserSummary.model_validate(c.author),
        )
        for c in sorted(task.comments, key=lambda x: x.created_at)
    ]
    return TaskDetailResponse(**base.model_dump(), comments=comments)


@route.patch("/tasks/{task_id}", response_model=TaskResponse)
async def update_task(
    task_id: uuid.UUID,
    data: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task, project, _ = await _load_task_for_member(
        db, task_id, current_user, min_role=ProjectRole.member
    )

    fields_set = data.model_fields_set
    assignee_changed = "assignee_id" in fields_set and data.assignee_id != task.assignee_id
    if assignee_changed:
        _require_admin(current_user, "only admins can assign tasks")
    assignee_to_check = data.assignee_id if "assignee_id" in fields_set else None
    labels_to_check = data.label_ids if "label_ids" in fields_set else None

    resolved_labels = await _validate_assignee_and_labels(
        db, project, assignee_to_check, labels_to_check
    )

    for field in ("title", "description", "priority", "position", "due_date", "assignee_id"):
        if field in fields_set:
            setattr(task, field, getattr(data, field))

    if "status" in fields_set and data.status is not None:
        _apply_status_transition(task, data.status)

    if assignee_changed:
        task.assignee_time = (
            datetime.now(tz=timezone.utc) if data.assignee_id is not None else None
        )

    if resolved_labels is not None:
        task.labels = resolved_labels

    project.updated_at = datetime.now(tz=timezone.utc)
    await db.commit()

    loaded = await load_task_with_relations(db, task.id)
    assert loaded is not None
    return (await serialize_tasks(db, [loaded]))[0]


@route.patch("/tasks/{task_id}/move", response_model=TaskResponse)
async def move_task(
    task_id: uuid.UUID,
    data: TaskMove,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task, project, _ = await _load_task_for_member(
        db, task_id, current_user, min_role=ProjectRole.member
    )

    siblings = (
        (
            await db.execute(
                select(Task)
                .where(
                    Task.project_id == task.project_id,
                    Task.status == data.status,
                    Task.id != task.id,
                )
                .order_by(Task.position.asc(), Task.created_at.asc())
            )
        )
        .scalars()
        .all()
    )

    insert_at = min(data.position, len(siblings))
    ordered = list(siblings)
    _apply_status_transition(task, data.status)
    ordered.insert(insert_at, task)
    for idx, item in enumerate(ordered):
        item.position = idx

    project.updated_at = datetime.now(tz=timezone.utc)
    await db.commit()

    loaded = await load_task_with_relations(db, task.id)
    assert loaded is not None
    return (await serialize_tasks(db, [loaded]))[0]


@route.post("/tasks/{task_id}/complete", response_model=TaskResponse)
async def complete_task(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task, project, _ = await _load_task_for_member(
        db, task_id, current_user, min_role=ProjectRole.member
    )
    _apply_status_transition(task, TaskStatus.done)
    project.updated_at = datetime.now(tz=timezone.utc)
    await db.commit()

    loaded = await load_task_with_relations(db, task.id)
    assert loaded is not None
    return (await serialize_tasks(db, [loaded]))[0]


@route.delete("/tasks/{task_id}", status_code=204)
async def delete_task(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _require_admin(current_user, "only admins can delete tasks")
    task, _, _ = await _load_task_for_member(
        db, task_id, current_user, min_role=ProjectRole.member
    )
    await db.delete(task)
    await db.commit()


@route.post(
    "/tasks/{task_id}/checklist",
    status_code=201,
    response_model=ChecklistItemResponse,
)
async def add_checklist_item(
    task_id: uuid.UUID,
    data: ChecklistItemCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task, _, _ = await _load_task_for_member(
        db, task_id, current_user, min_role=ProjectRole.member
    )
    max_pos = (
        await db.execute(
            select(func.coalesce(func.max(TaskChecklistItem.position), -1)).where(
                TaskChecklistItem.task_id == task.id
            )
        )
    ).scalar_one()

    item = TaskChecklistItem(
        task_id=task.id,
        title=data.title,
        position=max_pos + 1,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return ChecklistItemResponse.model_validate(item)


@route.patch(
    "/tasks/{task_id}/checklist/{item_id}",
    response_model=ChecklistItemResponse,
)
async def update_checklist_item(
    task_id: uuid.UUID,
    item_id: uuid.UUID,
    data: ChecklistItemUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task, _, _ = await _load_task_for_member(
        db, task_id, current_user, min_role=ProjectRole.member
    )
    item = next((i for i in task.checklist_items if i.id == item_id), None)
    if item is None:
        raise HTTPException(status_code=404, detail="checklist item not found")

    for field, value in data.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(item, field, value)
    await db.commit()
    await db.refresh(item)
    return ChecklistItemResponse.model_validate(item)


@route.delete("/tasks/{task_id}/checklist/{item_id}", status_code=204)
async def delete_checklist_item(
    task_id: uuid.UUID,
    item_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task, _, _ = await _load_task_for_member(
        db, task_id, current_user, min_role=ProjectRole.member
    )
    item = next((i for i in task.checklist_items if i.id == item_id), None)
    if item is None:
        raise HTTPException(status_code=404, detail="checklist item not found")
    await db.delete(item)
    await db.commit()


@route.post("/tasks/{task_id}/comments", status_code=201, response_model=CommentResponse)
async def add_comment(
    task_id: uuid.UUID,
    data: CommentCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task, _, _ = await _load_task_for_member(
        db, task_id, current_user, min_role=ProjectRole.member
    )
    comment = TaskComment(
        task_id=task.id,
        author_id=current_user.id,
        content=data.content,
    )
    db.add(comment)
    await db.commit()
    await db.refresh(comment)
    return CommentResponse(
        id=comment.id,
        task_id=comment.task_id,
        author_id=comment.author_id,
        content=comment.content,
        created_at=comment.created_at,
        updated_at=comment.updated_at,
        author=UserSummary.model_validate(current_user),
    )


@route.delete("/tasks/{task_id}/comments/{comment_id}", status_code=204)
async def delete_comment(
    task_id: uuid.UUID,
    comment_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    task, _, role = await _load_task_for_member(
        db, task_id, current_user, min_role=ProjectRole.viewer, include_comments=True
    )
    comment = next((c for c in task.comments if c.id == comment_id), None)
    if comment is None:
        raise HTTPException(status_code=404, detail="comment not found")

    if comment.author_id != current_user.id and role not in (
        ProjectRole.admin,
        ProjectRole.owner,
    ):
        raise HTTPException(status_code=403, detail="cannot delete another user's comment")

    await db.delete(comment)
    await db.commit()
