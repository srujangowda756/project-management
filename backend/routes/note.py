import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from common_functions.activity_helpers import log_activity
from core.auth import get_current_user
from database import get_db
from model.note import Note
from model.user import User
from schema.note import NoteCreate, NoteResponse, NoteUpdate

route = APIRouter(prefix="/notes", tags=["notes"])


async def _get_owned_note(
    db: AsyncSession,
    note_id: uuid.UUID,
    user: User,
) -> Note:
    note = (
        await db.execute(
            select(Note).where(Note.id == note_id, Note.user_id == user.id)
        )
    ).scalars().first()
    if note is None:
        raise HTTPException(status_code=404, detail="note not found")
    return note


@route.get("", response_model=list[NoteResponse])
async def list_notes(
    q: Optional[str] = Query(default=None, max_length=120),
    pinned: Optional[bool] = None,
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Note).where(Note.user_id == current_user.id)
    if pinned is not None:
        stmt = stmt.where(Note.is_pinned == pinned)
    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(or_(Note.title.ilike(pattern), Note.content.ilike(pattern)))
    stmt = (
        stmt.order_by(Note.is_pinned.desc(), Note.updated_at.desc())
        .offset(offset)
        .limit(limit)
    )
    notes = (await db.execute(stmt)).scalars().all()
    return [NoteResponse.model_validate(n) for n in notes]


@route.post("", status_code=201, response_model=NoteResponse)
async def create_note(
    data: NoteCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    note_id = uuid.uuid4()
    note = Note(
        id=note_id,
        user_id=current_user.id,
        title=data.title,
        content=data.content,
        is_pinned=data.is_pinned,
    )
    db.add(note)
    log_activity(
        db,
        user_id=current_user.id,
        action="note_created",
        entity_type="note",
        entity_id=note_id,
        summary=f"Created note: {data.title}",
    )
    await db.commit()
    await db.refresh(note)
    return NoteResponse.model_validate(note)


@route.get("/{note_id}", response_model=NoteResponse)
async def get_note(
    note_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    note = await _get_owned_note(db, note_id, current_user)
    return NoteResponse.model_validate(note)


@route.patch("/{note_id}", response_model=NoteResponse)
async def update_note(
    note_id: uuid.UUID,
    data: NoteUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    note = await _get_owned_note(db, note_id, current_user)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(note, field, value)
    await db.commit()
    await db.refresh(note)
    return NoteResponse.model_validate(note)


@route.delete("/{note_id}", status_code=204)
async def delete_note(
    note_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    note = await _get_owned_note(db, note_id, current_user)
    log_activity(
        db,
        user_id=current_user.id,
        action="note_deleted",
        entity_type="note",
        entity_id=note.id,
        summary=f"Deleted note: {note.title}",
    )
    await db.delete(note)
    await db.commit()
