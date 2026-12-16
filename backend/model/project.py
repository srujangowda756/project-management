import uuid
from datetime import datetime, timezone
import model.bug

from sqlalchemy import (
    Column,
    Date,
    DateTime,
    Enum,
    Index,
    JSON,
    String,
    Text,
    Uuid,
)
from sqlalchemy.orm import relationship

from database import Base
from model.enum import ProjectStatus


def _utcnow() -> datetime:
    return datetime.now(tz=timezone.utc)


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (
        Index("ix_projects_status_updated", "status", "updated_at"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(150), nullable=False, index=True)
    key = Column(String(10), nullable=False, index=True)
    description = Column(Text, nullable=True)
    color = Column(String(20), nullable=False, default="#6366f1")
    status = Column(
        Enum(ProjectStatus, name="project_status_enum"),
        nullable=False,
        default=ProjectStatus.active,
        server_default="active",
        index=True,
    )
    due_date = Column(Date, nullable=True)
    links = Column(JSON, nullable=True, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        default=_utcnow,
        onupdate=_utcnow,
        index=True,
    )

    tasks = relationship(
        "Task",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    bugs = relationship(
        "Bug",
        back_populates="project",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )