import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, case, delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from common_functions.activity_helpers import log_activity
from common_functions.project_helpers import (
    apply_task_search,
    serialize_tasks,
    task_breakdown_columns,
    task_relation_options,
    unpack_task_breakdowns,
)
from core.auth import require_role
from core.utlity import hash_password
from database import get_db
from model.activity import UserActivity
from model.enum import Role, TaskPriority, TaskStatus
from model.project import Project
from model.task import Task
from model.user import User
from schema.admin import (
    AdminUserActivityListResponse,
    AdminUserActivityResponse,
    AdminUserAnalytics,
    AdminUserDetailResponse,
    AdminUserPerformanceSummary,
    AdminUserProjectSummary,
    AdminUserResponse,
)
from schema.task import TaskResponse
from schema.user import UserRegister

route = APIRouter(prefix="/admin", tags=["admin"])

admin_only = require_role(Role.admin)


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _round_pct(numerator: int, denominator: int) -> float:
    return round((numerator / denominator) * 100.0, 1) if denominator > 0 else 0.0


async def _fetch_user_performance_map(
    db: AsyncSession,
    user_ids: Optional[list[uuid.UUID]] = None,
) -> dict[uuid.UUID, dict]:
    """Compute per-user task counts, completion speed, and on-time delivery metrics."""
    today = date.today()
    now_utc = datetime.now(tz=timezone.utc)
    cutoff_7d = now_utc - timedelta(days=7)
    cutoff_30d = now_utc - timedelta(days=30)

    count_stmt = select(
        Task.assignee_id,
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
        func.count(func.distinct(Task.project_id)).label("project_count"),
    ).where(Task.assignee_id.is_not(None))

    done_stmt = select(
        Task.assignee_id,
        Task.due_date,
        Task.completed_at,
        Task.assignee_time,
        Task.created_at,
    ).where(
        Task.assignee_id.is_not(None),
        Task.status == TaskStatus.done,
        Task.completed_at.is_not(None),
    )

    if user_ids is not None:
        if not user_ids:
            return {}
        count_stmt = count_stmt.where(Task.assignee_id.in_(user_ids))
        done_stmt = done_stmt.where(Task.assignee_id.in_(user_ids))

    metrics: dict[uuid.UUID, dict] = {}

    def _entry(uid: uuid.UUID) -> dict:
        if uid not in metrics:
            metrics[uid] = {
                "project_count": 0,
                "total_task_count": 0,
                "open_task_count": 0,
                "completed_task_count": 0,
                "overdue_task_count": 0,
                "on_time_count": 0,
                "late_count": 0,
                "completed_last_7d": 0,
                "completed_last_30d": 0,
                "completion_rate": 0.0,
                "on_time_rate": None,
                "avg_completion_hours": None,
                "_hours_sum": 0.0,
                "_hours_count": 0,
            }
        return metrics[uid]

    for uid, total, done, overdue, proj_count in (
        await db.execute(count_stmt.group_by(Task.assignee_id))
    ).all():
        t_cnt = int(total or 0)
        d_cnt = int(done or 0)
        m = _entry(uid)
        m["project_count"] = int(proj_count or 0)
        m["total_task_count"] = t_cnt
        m["completed_task_count"] = d_cnt
        m["open_task_count"] = max(0, t_cnt - d_cnt)
        m["overdue_task_count"] = int(overdue or 0)
        m["completion_rate"] = _round_pct(d_cnt, t_cnt)

    for uid, due_d, comp_at, assigned_at, created_at in (await db.execute(done_stmt)).all():
        m = _entry(uid)
        comp_utc = _ensure_utc(comp_at)
        if comp_utc >= cutoff_7d:
            m["completed_last_7d"] += 1
        if comp_utc >= cutoff_30d:
            m["completed_last_30d"] += 1
        if due_d is not None:
            if comp_utc.date() <= due_d:
                m["on_time_count"] += 1
            else:
                m["late_count"] += 1
        start_dt = assigned_at or created_at
        if start_dt is not None:
            diff_hours = max(
                0.0, (comp_utc - _ensure_utc(start_dt)).total_seconds() / 3600.0
            )
            m["_hours_sum"] += diff_hours
            m["_hours_count"] += 1

    for m in metrics.values():
        due_total = m["on_time_count"] + m["late_count"]
        if due_total > 0:
            m["on_time_rate"] = _round_pct(m["on_time_count"], due_total)
        if m["_hours_count"] > 0:
            m["avg_completion_hours"] = round(m["_hours_sum"] / m["_hours_count"], 1)

    return metrics


async def _build_admin_user_detail(
    db: AsyncSession,
    user: User,
    task_limit: int = 30,
    task_offset: int = 0,
) -> AdminUserDetailResponse:
    """Assemble project and paginated task summaries for a single user."""
    today = date.today()
    stats_rows = (
        await db.execute(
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
            .where(Task.assignee_id == user.id)
            .group_by(Task.project_id)
        )
    ).all()

    total_task_count = 0
    done_count = 0
    overdue_count = 0
    per_project_counts: dict[uuid.UUID, dict[str, int]] = {}
    for pid, total, done, overdue in stats_rows:
        t_cnt = int(total or 0)
        d_cnt = int(done or 0)
        o_cnt = int(overdue or 0)
        total_task_count += t_cnt
        done_count += d_cnt
        overdue_count += o_cnt
        per_project_counts[pid] = {
            "total": t_cnt,
            "open": t_cnt - d_cnt,
            "done": d_cnt,
        }
    open_count = total_task_count - done_count

    all_project_ids = set(per_project_counts.keys())
    projects_map: dict[uuid.UUID, Project] = {}
    if all_project_ids:
        proj_models = (
            await db.execute(select(Project).where(Project.id.in_(all_project_ids)))
        ).scalars().all()
        for proj in proj_models:
            projects_map[proj.id] = proj

    tasks = (
        await db.execute(
            select(Task)
            .options(*task_relation_options())
            .where(Task.assignee_id == user.id)
            .order_by(Task.due_date.asc().nullslast(), Task.updated_at.desc())
            .offset(task_offset)
            .limit(task_limit)
        )
    ).scalars().all()
    serialized_tasks = await serialize_tasks(db, list(tasks))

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

    soon_cutoff = today + timedelta(days=7)
    status_cols, priority_cols = task_breakdown_columns()
    breakdown_row = (
        await db.execute(
            select(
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
            ).where(Task.assignee_id == user.id)
        )
    ).one()
    due_soon_count = int(breakdown_row[0] or 0)
    tasks_by_status, tasks_by_priority = unpack_task_breakdowns(breakdown_row[1:])

    all_users = (await db.execute(select(User).order_by(User.name.asc()))).scalars().all()
    perf_map = await _fetch_user_performance_map(db)
    user_perf = perf_map.get(user.id, {})

    analytics = AdminUserAnalytics(
        completion_rate=user_perf.get("completion_rate", _round_pct(done_count, total_task_count)),
        on_time_count=user_perf.get("on_time_count", 0),
        late_count=user_perf.get("late_count", 0),
        on_time_rate=user_perf.get("on_time_rate"),
        due_soon_count=due_soon_count,
        completed_last_7d=user_perf.get("completed_last_7d", 0),
        completed_last_30d=user_perf.get("completed_last_30d", 0),
        avg_completion_hours=user_perf.get("avg_completion_hours"),
        tasks_by_status=tasks_by_status,
        tasks_by_priority=tasks_by_priority,
    )

    team_performance = [
        AdminUserPerformanceSummary(
            id=u.id,
            name=u.name,
            email=u.email,
            role=u.role,
            project_count=perf_map.get(u.id, {}).get("project_count", 0),
            total_task_count=perf_map.get(u.id, {}).get("total_task_count", 0),
            open_task_count=perf_map.get(u.id, {}).get("open_task_count", 0),
            completed_task_count=perf_map.get(u.id, {}).get("completed_task_count", 0),
            overdue_task_count=perf_map.get(u.id, {}).get("overdue_task_count", 0),
            completed_last_30d=perf_map.get(u.id, {}).get("completed_last_30d", 0),
            completion_rate=perf_map.get(u.id, {}).get("completion_rate", 0.0),
            on_time_rate=perf_map.get(u.id, {}).get("on_time_rate"),
            avg_completion_hours=perf_map.get(u.id, {}).get("avg_completion_hours"),
        )
        for u in all_users
    ]
    team_performance.sort(
        key=lambda item: (
            -item.completed_task_count,
            -item.completion_rate,
            item.name.lower(),
        )
    )

    total_activity_count = int(
        (
            await db.execute(
                select(func.count(UserActivity.id)).where(UserActivity.user_id == user.id)
            )
        ).scalar_one()
        or 0
    )
    activity_rows = (
        await db.execute(
            select(UserActivity)
            .where(UserActivity.user_id == user.id)
            .order_by(UserActivity.created_at.desc())
            .limit(25)
        )
    ).scalars().all()
    activities = [AdminUserActivityResponse.model_validate(a) for a in activity_rows]

    return AdminUserDetailResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        created_at=user.created_at,
        total_task_count=total_task_count,
        open_task_count=open_count,
        completed_task_count=done_count,
        overdue_task_count=overdue_count,
        analytics=analytics,
        team_performance=team_performance,
        projects=proj_summaries,
        tasks=serialized_tasks,
        activities=activities,
        total_activity_count=total_activity_count,
    )


@route.get("/users", response_model=list[AdminUserResponse])
async def list_admin_users(
    q: Optional[str] = Query(default=None, max_length=100),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(User.name.ilike(pattern), User.email.ilike(pattern)))
    users = (
        await db.execute(stmt.order_by(User.name.asc()).offset(offset).limit(limit))
    ).scalars().all()
    perf_map = await _fetch_user_performance_map(db, [u.id for u in users])
    return [
        AdminUserResponse(
            id=u.id,
            name=u.name,
            email=u.email,
            role=u.role,
            created_at=u.created_at,
            project_count=perf_map.get(u.id, {}).get("project_count", 0),
            total_task_count=perf_map.get(u.id, {}).get("total_task_count", 0),
            open_task_count=perf_map.get(u.id, {}).get("open_task_count", 0),
            completed_task_count=perf_map.get(u.id, {}).get("completed_task_count", 0),
            overdue_task_count=perf_map.get(u.id, {}).get("overdue_task_count", 0),
            completed_last_30d=perf_map.get(u.id, {}).get("completed_last_30d", 0),
            completion_rate=perf_map.get(u.id, {}).get("completion_rate", 0.0),
            on_time_rate=perf_map.get(u.id, {}).get("on_time_rate"),
        )
        for u in users
    ]


@route.get("/users/{user_id}", response_model=AdminUserDetailResponse)
async def get_admin_user(
    user_id: uuid.UUID,
    task_limit: int = Query(default=30, ge=1, le=100),
    task_offset: int = Query(default=0, ge=0),
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    target = (
        await db.execute(select(User).where(User.id == user_id))
    ).scalars().first()
    if target is None:
        raise HTTPException(status_code=404, detail="user not found")
    return await _build_admin_user_detail(
        db, target, task_limit=task_limit, task_offset=task_offset
    )


@route.get("/users/{user_id}/activities", response_model=AdminUserActivityListResponse)
async def list_admin_user_activities(
    user_id: uuid.UUID,
    category: Optional[str] = Query(
        default=None, pattern="^(auth|task|bug|project|note|user)$"
    ),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    target_exists = (
        await db.execute(select(User.id).where(User.id == user_id))
    ).scalar_one_or_none()
    if target_exists is None:
        raise HTTPException(status_code=404, detail="user not found")

    stmt = select(UserActivity).where(UserActivity.user_id == user_id)
    count_stmt = select(func.count(UserActivity.id)).where(
        UserActivity.user_id == user_id
    )
    if category is not None:
        stmt = stmt.where(UserActivity.entity_type == category)
        count_stmt = count_stmt.where(UserActivity.entity_type == category)

    total_count = int((await db.execute(count_stmt)).scalar_one() or 0)
    rows = (
        await db.execute(
            stmt.order_by(UserActivity.created_at.desc())
            .offset(offset)
            .limit(limit)
        )
    ).scalars().all()
    return AdminUserActivityListResponse(
        activities=[AdminUserActivityResponse.model_validate(r) for r in rows],
        total_count=total_count,
    )


@route.get("/tasks", response_model=list[TaskResponse])
async def list_admin_tasks(
    project_id: Optional[uuid.UUID] = None,
    assignee_id: Optional[uuid.UUID] = None,
    unassigned: bool = False,
    status: Optional[TaskStatus] = None,
    priority: Optional[TaskPriority] = None,
    completion: Optional[str] = Query(default=None, pattern="^(active|completed)$"),
    q: Optional[str] = Query(default=None, max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Task).options(*task_relation_options())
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
        stmt = apply_task_search(stmt, q, include_project=True)

    stmt = (
        stmt.order_by(
            Task.completed_at.desc().nullslast(),
            Task.due_date.asc().nullslast(),
            Task.updated_at.desc(),
        )
        .offset(offset)
        .limit(limit)
    )
    tasks = (await db.execute(stmt)).scalars().unique().all()
    return await serialize_tasks(db, list(tasks))


@route.post("/add-new-user", status_code=201, response_model=AdminUserResponse)
async def add_new_user(
    data: UserRegister,
    actor: User = Depends(admin_only),
    db: AsyncSession = Depends(get_db),
):
    new_id = uuid.uuid4()
    new_user = User(
        id=new_id,
        name=data.name,
        email=data.email,
        password_hash=await hash_password(data.password),
        role=data.role,
    )
    try:
        db.add(new_user)
        log_activity(
            db,
            user_id=actor.id,
            action="user_created",
            entity_type="user",
            entity_id=new_id,
            summary=f"Created user {data.name} ({data.email})",
        )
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
    result = await db.execute(delete(User).where(User.id == id))
    if result.rowcount == 0:
        await db.rollback()
        raise HTTPException(status_code=404, detail="user not found")
    log_activity(
        db,
        user_id=actor.id,
        action="user_removed",
        entity_type="user",
        entity_id=id,
        summary=f"Removed user {id}",
    )
    await db.commit()
    return {"detail": "user removed", "id": str(id)}
