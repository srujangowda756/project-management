import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Column,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import relationship

from database import Base
from model.enum import BugSeverity, BugStatus


def _utcnow() -> datetime:
    return datetime.now(tz=timezone.utc)


class Bug(Base):
    __tablename__ = "bugs"
    __table_args__ = (
        UniqueConstraint("project_id", "bug_number", name="uq_project_bug_number"),
        Index("ix_bugs_project_status_updated", "project_id", "status", "updated_at"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("projects.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    bug_number = Column(Integer, nullable=False)
    title = Column(String(250), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(
        Enum(BugStatus, name="bug_status_enum"),
        nullable=False,
        default=BugStatus.open,
        server_default="open",
        index=True,
    )
    severity = Column(
        Enum(BugSeverity, name="bug_severity_enum"),
        nullable=False,
        default=BugSeverity.medium,
        server_default="medium",
    )
    reporter_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_by_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    retested_by_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    retested_at = Column(DateTime(timezone=True), nullable=True)
    reopened_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        default=_utcnow,
        onupdate=_utcnow,
    )

    project = relationship("Project", back_populates="bugs")
    reporter = relationship("User", foreign_keys=[reporter_id])
    resolved_by = relationship("User", foreign_keys=[resolved_by_id])
    retested_by = relationship("User", foreign_keys=[retested_by_id])
    comments = relationship(
        "BugComment",
        back_populates="bug",
        cascade="all, delete-orphan",
        order_by="BugComment.created_at",
        passive_deletes=True,
    )


class BugComment(Base):
    __tablename__ = "bug_comments"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    bug_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("bugs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    author_id = Column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        default=_utcnow,
        onupdate=_utcnow,
    )

    bug = relationship("Bug", back_populates="comments")
    author = relationship("User")
