import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import Integer, case, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from common_functions.activity_helpers import log_activity
from common_functions.project_helpers import require_project_access
from core.auth import get_current_user
from database import get_db
from model.bug import Bug, BugComment
from model.enum import BugSeverity, BugStatus, Role
from model.user import User
from schema.bug import (
    BugCommentCreate,
    BugCommentResponse,
    BugCreate,
    BugDetailResponse,
    BugListResponse,
    BugResponse,
    BugUpdate,
)
from schema.project import UserSummary

route = APIRouter(tags=["bugs"])


def _bug_relation_options(include_comments: bool = False) -> list:
    options = [
        joinedload(Bug.project),
        joinedload(Bug.reporter),
        joinedload(Bug.resolved_by),
        joinedload(Bug.retested_by),
    ]
    if include_comments:
        options.append(selectinload(Bug.comments).selectinload(BugComment.author))
    return options


async def _load_bug(
    db: AsyncSession,
    bug_id: uuid.UUID,
    include_comments: bool = False,
) -> Bug:
    bug = (
        await db.execute(
            select(Bug)
            .options(*_bug_relation_options(include_comments=include_comments))
            .where(Bug.id == bug_id)
            .execution_options(populate_existing=True)
        )
    ).scalars().first()
    if bug is None:
        raise HTTPException(status_code=404, detail="bug not found")
    return bug


async def _serialize_bugs(
    db: AsyncSession,
    bugs: list[Bug],
) -> list[BugResponse]:
    if not bugs:
        return []
    bug_ids = [b.id for b in bugs]
    comment_counts: dict[uuid.UUID, int] = dict(
        (
            await db.execute(
                select(BugComment.bug_id, func.count(BugComment.id))
                .where(BugComment.bug_id.in_(bug_ids))
                .group_by(BugComment.bug_id)
            )
        ).all()
    )
    items: list[BugResponse] = []
    for bug in bugs:
        items.append(
            BugResponse(
                id=bug.id,
                project_id=bug.project_id,
                project_key=bug.project.key,
                project_name=bug.project.name,
                project_color=bug.project.color,
                bug_number=bug.bug_number,
                bug_key=f"{bug.project.key}-B{bug.bug_number}",
                title=bug.title,
                description=bug.description,
                status=bug.status,
                severity=bug.severity,
                reporter_id=bug.reporter_id,
                reporter=UserSummary.model_validate(bug.reporter) if bug.reporter else None,
                resolved_by_id=bug.resolved_by_id,
                resolved_by=(
                    UserSummary.model_validate(bug.resolved_by) if bug.resolved_by else None
                ),
                resolved_at=bug.resolved_at,
                retested_by_id=bug.retested_by_id,
                retested_by=(
                    UserSummary.model_validate(bug.retested_by) if bug.retested_by else None
                ),
                retested_at=bug.retested_at,
                reopened_at=bug.reopened_at,
                comment_count=comment_counts.get(bug.id, 0),
                created_at=bug.created_at,
                updated_at=bug.updated_at,
            )
        )
    return items


def _apply_bug_status(bug: Bug, new_status: BugStatus, actor: User) -> None:
    now = datetime.now(tz=timezone.utc)
    if new_status == BugStatus.resolved:
        bug.resolved_by_id = actor.id
        bug.resolved_at = now
    elif new_status == BugStatus.retesting:
        bug.retested_by_id = actor.id
        bug.retested_at = now
    elif new_status == BugStatus.open:
        bug.resolved_by_id = None
        bug.resolved_at = None
        if bug.status != BugStatus.open:
            bug.reopened_at = now
    bug.status = new_status


@route.get("/projects/{project_id}/bugs", response_model=BugListResponse)
async def list_project_bugs(
    project_id: uuid.UUID,
    status: Optional[BugStatus] = None,
    severity: Optional[BugSeverity] = None,
    q: Optional[str] = Query(default=None, max_length=120),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await require_project_access(db, project_id)

    counts_row = (
        await db.execute(
            select(
                func.count(Bug.id),
                func.coalesce(func.sum(case((Bug.status == BugStatus.open, 1), else_=0)), 0),
                func.coalesce(func.sum(case((Bug.status == BugStatus.resolved, 1), else_=0)), 0),
                func.coalesce(func.sum(case((Bug.status == BugStatus.retesting, 1), else_=0)), 0),
            ).where(Bug.project_id == project_id)
        )
    ).one()
    total_count = int(counts_row[0] or 0)
    open_count = int(counts_row[1] or 0)
    resolved_count = int(counts_row[2] or 0)
    retesting_count = int(counts_row[3] or 0)

    stmt = (
        select(Bug)
        .options(*_bug_relation_options())
        .where(Bug.project_id == project_id)
    )
    if status is not None:
        stmt = stmt.where(Bug.status == status)
    if severity is not None:
        stmt = stmt.where(Bug.severity == severity)
    if q and q.strip():
        term = q.strip()
        pattern = f"%{term}%"
        conditions = [Bug.title.ilike(pattern), Bug.description.ilike(pattern)]
        digits = term.lstrip("#")
        if "-" in digits:
            digits = digits.rsplit("-", 1)[-1]
        if digits.upper().startswith("B"):
            digits = digits[1:]
        if digits.isdigit():
            conditions.append(Bug.bug_number == int(digits))
        else:
            conditions.append(cast(Bug.bug_number, Integer).is_(None))
        stmt = stmt.where(or_(*conditions))

    bugs = (
        await db.execute(
            stmt.order_by(
                case(
                    (Bug.status == BugStatus.open, 0),
                    (Bug.status == BugStatus.retesting, 1),
                    else_=2,
                ),
                Bug.updated_at.desc(),
            )
            .offset(offset)
            .limit(limit)
        )
    ).scalars().unique().all()

    return BugListResponse(
        bugs=await _serialize_bugs(db, list(bugs)),
        total_count=total_count,
        open_count=open_count,
        resolved_count=resolved_count,
        retesting_count=retesting_count,
    )


@route.post("/projects/{project_id}/bugs", status_code=201, response_model=BugResponse)
async def create_bug(
    project_id: uuid.UUID,
    data: BugCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    project = await require_project_access(db, project_id)
    max_num = (
        await db.execute(
            select(func.coalesce(func.max(Bug.bug_number), 0)).where(
                Bug.project_id == project_id
            )
        )
    ).scalar_one()

    now = datetime.now(tz=timezone.utc)
    project.updated_at = now
    bug_id = uuid.uuid4()
    bug_num = max_num + 1
    bug_key = f"{project.key}-B{bug_num}"
    bug = Bug(
        id=bug_id,
        project_id=project.id,
        bug_number=bug_num,
        title=data.title,
        description=data.description,
        severity=data.severity,
        status=BugStatus.open,
        reporter_id=current_user.id,
    )
    db.add(bug)
    log_activity(
        db,
        user_id=current_user.id,
        action="bug_reported",
        entity_type="bug",
        entity_id=bug_id,
        entity_key=bug_key,
        summary=f"Reported bug {bug_key}: {data.title}",
    )
    await db.commit()

    loaded = await _load_bug(db, bug.id)
    return (await _serialize_bugs(db, [loaded]))[0]


@route.get("/bugs/{bug_id}", response_model=BugDetailResponse)
async def get_bug(
    bug_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    bug = await _load_bug(db, bug_id, include_comments=True)
    base = (await _serialize_bugs(db, [bug]))[0]
    comments = [
        BugCommentResponse(
            id=c.id,
            bug_id=c.bug_id,
            author_id=c.author_id,
            content=c.content,
            created_at=c.created_at,
            updated_at=c.updated_at,
            author=UserSummary.model_validate(c.author),
        )
        for c in sorted(bug.comments, key=lambda x: x.created_at)
    ]
    return BugDetailResponse(**base.model_dump(), comments=comments)


@route.patch("/bugs/{bug_id}", response_model=BugResponse)
async def update_bug(
    bug_id: uuid.UUID,
    data: BugUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    bug = await _load_bug(db, bug_id)
    fields_set = data.model_fields_set
    for field in ("title", "description", "severity"):
        if field in fields_set:
            setattr(bug, field, getattr(data, field))
    action = "bug_updated"
    if "status" in fields_set and data.status is not None:
        _apply_bug_status(bug, data.status, current_user)
        action = (
            "bug_resolved"
            if data.status == BugStatus.resolved
            else "bug_retested"
            if data.status == BugStatus.retesting
            else "bug_reopened"
        )
    bug_key = f"{bug.project.key}-B{bug.bug_number}"
    log_activity(
        db,
        user_id=current_user.id,
        action=action,
        entity_type="bug",
        entity_id=bug.id,
        entity_key=bug_key,
        summary=f"Updated bug {bug_key} ({bug.status.value}): {bug.title}",
    )
    bug.project.updated_at = datetime.now(tz=timezone.utc)
    await db.commit()

    loaded = await _load_bug(db, bug.id)
    return (await _serialize_bugs(db, [loaded]))[0]


@route.post("/bugs/{bug_id}/resolve", response_model=BugResponse)
async def resolve_bug(
    bug_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    bug = await _load_bug(db, bug_id)
    _apply_bug_status(bug, BugStatus.resolved, current_user)
    bug_key = f"{bug.project.key}-B{bug.bug_number}"
    log_activity(
        db,
        user_id=current_user.id,
        action="bug_resolved",
        entity_type="bug",
        entity_id=bug.id,
        entity_key=bug_key,
        summary=f"Resolved bug {bug_key}: {bug.title}",
    )
    bug.project.updated_at = datetime.now(tz=timezone.utc)
    await db.commit()

    loaded = await _load_bug(db, bug.id)
    return (await _serialize_bugs(db, [loaded]))[0]


@route.post("/bugs/{bug_id}/retest", response_model=BugResponse)
async def retest_bug(
    bug_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    bug = await _load_bug(db, bug_id)
    _apply_bug_status(bug, BugStatus.retesting, current_user)
    bug_key = f"{bug.project.key}-B{bug.bug_number}"
    log_activity(
        db,
        user_id=current_user.id,
        action="bug_retested",
        entity_type="bug",
        entity_id=bug.id,
        entity_key=bug_key,
        summary=f"Moved bug {bug_key} to retest: {bug.title}",
    )
    bug.project.updated_at = datetime.now(tz=timezone.utc)
    await db.commit()

    loaded = await _load_bug(db, bug.id)
    return (await _serialize_bugs(db, [loaded]))[0]


@route.post("/bugs/{bug_id}/reopen", response_model=BugResponse)
async def reopen_bug(
    bug_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    bug = await _load_bug(db, bug_id)
    _apply_bug_status(bug, BugStatus.open, current_user)
    bug_key = f"{bug.project.key}-B{bug.bug_number}"
    log_activity(
        db,
        user_id=current_user.id,
        action="bug_reopened",
        entity_type="bug",
        entity_id=bug.id,
        entity_key=bug_key,
        summary=f"Reopened bug {bug_key}: {bug.title}",
    )
    bug.project.updated_at = datetime.now(tz=timezone.utc)
    await db.commit()

    loaded = await _load_bug(db, bug.id)
    return (await _serialize_bugs(db, [loaded]))[0]


@route.delete("/bugs/{bug_id}", status_code=204)
async def delete_bug(
    bug_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    bug = await _load_bug(db, bug_id)
    if current_user.role != Role.admin and bug.reporter_id != current_user.id:
        raise HTTPException(
            status_code=403,
            detail="only the bug reporter or an admin can delete this bug",
        )
    bug_key = f"{bug.project.key}-B{bug.bug_number}"
    log_activity(
        db,
        user_id=current_user.id,
        action="bug_deleted",
        entity_type="bug",
        entity_id=bug.id,
        entity_key=bug_key,
        summary=f"Deleted bug {bug_key}: {bug.title}",
    )
    bug.project.updated_at = datetime.now(tz=timezone.utc)
    await db.delete(bug)
    await db.commit()


@route.post("/bugs/{bug_id}/comments", status_code=201, response_model=BugCommentResponse)
async def add_bug_comment(
    bug_id: uuid.UUID,
    data: BugCommentCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    bug = await _load_bug(db, bug_id)
    comment = BugComment(bug_id=bug.id, author_id=current_user.id, content=data.content)
    db.add(comment)
    bug_key = f"{bug.project.key}-B{bug.bug_number}"
    log_activity(
        db,
        user_id=current_user.id,
        action="bug_commented",
        entity_type="bug",
        entity_id=bug.id,
        entity_key=bug_key,
        summary=f"Commented on bug {bug_key}: {bug.title}",
    )
    bug.project.updated_at = datetime.now(tz=timezone.utc)
    await db.commit()
    await db.refresh(comment)
    return BugCommentResponse(
        id=comment.id,
        bug_id=comment.bug_id,
        author_id=comment.author_id,
        content=comment.content,
        created_at=comment.created_at,
        updated_at=comment.updated_at,
        author=UserSummary.model_validate(current_user),
    )


@route.delete("/bugs/{bug_id}/comments/{comment_id}", status_code=204)
async def delete_bug_comment(
    bug_id: uuid.UUID,
    comment_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _load_bug(db, bug_id)
    comment = (
        await db.execute(
            select(BugComment).where(
                BugComment.id == comment_id,
                BugComment.bug_id == bug_id,
            )
        )
    ).scalars().first()
    if comment is None:
        raise HTTPException(status_code=404, detail="comment not found")
    if comment.author_id != current_user.id and current_user.role != Role.admin:
        raise HTTPException(status_code=403, detail="cannot delete another user's comment")
    await db.delete(comment)
    await db.commit()
