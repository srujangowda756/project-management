import uuid
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from common_functions.activity_helpers import log_activity
from common_functions.project_helpers import (
    apply_task_search,
    load_task_with_relations,
    require_project_access,
    serialize_tasks,
    task_relation_options,
)
from core.auth import get_current_user
from database import get_db
from model.enum import Role, TaskPriority, TaskStatus
from model.project import Project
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


async def _validate_assignee(
    db: AsyncSession,
    assignee_id: Optional[uuid.UUID],
) -> None:
    if assignee_id is not None:
        assignee = (
            await db.execute(select(User.id).where(User.id == assignee_id))
        ).scalar_one_or_none()
        if assignee is None:
            raise HTTPException(
                status_code=400, detail="assignee user not found"
            )


def _require_assignee_to_complete(task: Task, user: User) -> None:
    if task.assignee_id != user.id:
        raise HTTPException(
            status_code=403,
            detail="only the assigned user can complete this task",
        )


def _assert_task_visible(task: Task, user: User) -> None:
    if user.role != Role.admin and (
        task.assignee_id != user.id or task.status == TaskStatus.done
    ):
        raise HTTPException(status_code=404, detail="task not found")


async def _load_task_with_project(
    db: AsyncSession,
    task_id: uuid.UUID,
    user: User,
    include_checklists: bool = False,
    include_comments: bool = False,
) -> tuple[Task, Project]:
    task = await load_task_with_relations(
        db,
        task_id,
        include_checklists=include_checklists,
        include_comments=include_comments,
    )
    if task is None:
        raise HTTPException(status_code=404, detail="task not found")
    _assert_task_visible(task, user)
    project = await require_project_access(db, task.project_id)
    return task, project


@route.get("/tasks/my", response_model=list[TaskResponse])
async def list_my_tasks(
    status: Optional[TaskStatus] = None,
    priority: Optional[TaskPriority] = None,
    overdue: Optional[bool] = None,
    q: Optional[str] = Query(default=None, max_length=120),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Task)
        .options(*task_relation_options())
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
        stmt = apply_task_search(stmt, q, include_project=True)

    stmt = (
        stmt.order_by(Task.due_date.asc().nullslast(), Task.updated_at.desc())
        .offset(offset)
        .limit(limit)
    )
    tasks = (await db.execute(stmt)).scalars().unique().all()
    return await serialize_tasks(db, list(tasks))


@route.get("/projects/{project_id}/tasks", response_model=list[TaskResponse])
async def list_project_tasks(
    project_id: uuid.UUID,
    status: Optional[TaskStatus] = None,
    priority: Optional[TaskPriority] = None,
    assignee_id: Optional[uuid.UUID] = None,
    unassigned: bool = False,
    overdue: bool = False,
    q: Optional[str] = Query(default=None, max_length=120),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_project_access(db, project_id)

    stmt = (
        select(Task)
        .options(*task_relation_options())
        .where(Task.project_id == project_id)
    )
    if status is not None:
        stmt = stmt.where(Task.status == status)
    if current_user.role != Role.admin:
        stmt = stmt.where(
            Task.assignee_id == current_user.id,
            Task.status != TaskStatus.done,
        )
    if priority is not None:
        stmt = stmt.where(Task.priority == priority)
    if current_user.role == Role.admin:
        if unassigned:
            stmt = stmt.where(Task.assignee_id.is_(None))
        elif assignee_id is not None:
            stmt = stmt.where(Task.assignee_id == assignee_id)
    if overdue:
        stmt = stmt.where(
            Task.due_date.is_not(None),
            Task.due_date < date.today(),
            Task.status != TaskStatus.done,
        )
    if q and q.strip():
        stmt = apply_task_search(stmt, q, include_project=True)

    stmt = (
        stmt.order_by(Task.position.asc(), Task.created_at.asc())
        .offset(offset)
        .limit(limit)
    )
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
    if data.status == TaskStatus.done and data.assignee_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="only the assigned user can complete this task",
        )
    project = await require_project_access(db, project_id)
    await _validate_assignee(db, data.assignee_id)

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
    task_id = uuid.uuid4()
    task_num = max_num + 1
    task = Task(
        id=task_id,
        project_id=project.id,
        task_number=task_num,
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
    )
    db.add(task)
    log_activity(
        db,
        user_id=current_user.id,
        action="task_created",
        entity_type="task",
        entity_id=task_id,
        entity_key=f"{project.key}-{task_num}",
        summary=f"Created task {project.key}-{task_num}: {data.title}",
    )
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
    task, _ = await _load_task_with_project(
        db, task_id, current_user, include_checklists=True, include_comments=True
    )
    base = (await serialize_tasks(db, [task], include_checklists=True))[0]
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
    task, project = await _load_task_with_project(db, task_id, current_user)

    fields_set = data.model_fields_set
    assignee_changed = "assignee_id" in fields_set and data.assignee_id != task.assignee_id
    if assignee_changed:
        _require_admin(current_user, "only admins can assign tasks")
    effective_assignee_id = (
        data.assignee_id if "assignee_id" in fields_set else task.assignee_id
    )
    if (
        "status" in fields_set
        and data.status == TaskStatus.done
        and task.status != TaskStatus.done
        and effective_assignee_id != current_user.id
    ):
        raise HTTPException(
            status_code=403,
            detail="only the assigned user can complete this task",
        )
    assignee_to_check = data.assignee_id if "assignee_id" in fields_set else None
    await _validate_assignee(db, assignee_to_check)

    was_done = task.status == TaskStatus.done
    for field in ("title", "description", "priority", "position", "due_date", "assignee_id"):
        if field in fields_set:
            setattr(task, field, getattr(data, field))

    if "status" in fields_set and data.status is not None:
        _apply_status_transition(task, data.status)

    if assignee_changed:
        task.assignee_time = (
            datetime.now(tz=timezone.utc) if data.assignee_id is not None else None
        )

    project.updated_at = datetime.now(tz=timezone.utc)
    task_key = f"{project.key}-{task.task_number}"
    completed_now = not was_done and task.status == TaskStatus.done
    log_activity(
        db,
        user_id=current_user.id,
        action="task_completed" if completed_now else "task_updated",
        entity_type="task",
        entity_id=task.id,
        entity_key=task_key,
        summary=(
            f"Completed task {task_key}: {task.title}"
            if completed_now
            else f"Updated task {task_key}: {task.title}"
        ),
    )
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
    task, project = await _load_task_with_project(db, task_id, current_user)
    _require_assignee_to_complete(task, current_user)
    _apply_status_transition(task, TaskStatus.done)
    project.updated_at = datetime.now(tz=timezone.utc)
    task_key = f"{project.key}-{task.task_number}"
    log_activity(
        db,
        user_id=current_user.id,
        action="task_completed",
        entity_type="task",
        entity_id=task.id,
        entity_key=task_key,
        summary=f"Completed task {task_key}: {task.title}",
    )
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
    task, project = await _load_task_with_project(db, task_id, current_user)
    task_key = f"{project.key}-{task.task_number}"
    log_activity(
        db,
        user_id=current_user.id,
        action="task_deleted",
        entity_type="task",
        entity_id=task.id,
        entity_key=task_key,
        summary=f"Deleted task {task_key}: {task.title}",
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
    task, _ = await _load_task_with_project(db, task_id, current_user)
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
    task, _ = await _load_task_with_project(
        db, task_id, current_user, include_checklists=True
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
    task, _ = await _load_task_with_project(
        db, task_id, current_user, include_checklists=True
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
    task, project = await _load_task_with_project(db, task_id, current_user)
    comment = TaskComment(
        task_id=task.id,
        author_id=current_user.id,
        content=data.content,
    )
    db.add(comment)
    task_key = f"{project.key}-{task.task_number}"
    log_activity(
        db,
        user_id=current_user.id,
        action="task_commented",
        entity_type="task",
        entity_id=task.id,
        entity_key=task_key,
        summary=f"Commented on task {task_key}: {task.title}",
    )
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
    task, _ = await _load_task_with_project(
        db, task_id, current_user, include_comments=True
    )
    comment = next((c for c in task.comments if c.id == comment_id), None)
    if comment is None:
        raise HTTPException(status_code=404, detail="comment not found")

    if comment.author_id != current_user.id and current_user.role != Role.admin:
        raise HTTPException(status_code=403, detail="cannot delete another user's comment")

    await db.delete(comment)
    await db.commit()
