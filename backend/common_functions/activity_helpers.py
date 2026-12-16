import uuid
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession

from model.activity import UserActivity


def log_activity(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    action: str,
    summary: str,
    entity_type: Optional[str] = None,
    entity_id: Optional[uuid.UUID] = None,
    entity_key: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> UserActivity:
    """Queue an audit activity entry in the current database transaction."""
    entry = UserActivity(
        user_id=user_id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        entity_key=entity_key,
        summary=summary[:300],
        ip_address=ip_address[:64] if ip_address else None,
    )
    db.add(entry)
    return entry
