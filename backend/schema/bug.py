import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from model.enum import BugSeverity, BugStatus
from schema.project import UserSummary


def _validate_non_blank(value: str, label: str) -> str:
    stripped = value.strip()
    if not stripped:
        raise ValueError(f"{label} cannot be blank")
    return stripped


class BugCreate(BaseModel):
    model_config = {"extra": "forbid"}

    title: str = Field(min_length=1, max_length=250)
    description: Optional[str] = Field(default=None, max_length=8000)
    severity: BugSeverity = BugSeverity.medium

    @field_validator("title")
    @classmethod
    def check_title(cls, v: str) -> str:
        return _validate_non_blank(v, "bug title")


class BugUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    title: Optional[str] = Field(default=None, min_length=1, max_length=250)
    description: Optional[str] = Field(default=None, max_length=8000)
    status: Optional[BugStatus] = None
    severity: Optional[BugSeverity] = None

    @field_validator("title")
    @classmethod
    def check_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            raise ValueError("title cannot be null")
        return _validate_non_blank(v, "bug title")


class BugCommentCreate(BaseModel):
    model_config = {"extra": "forbid"}

    content: str = Field(min_length=1, max_length=4000)

    @field_validator("content")
    @classmethod
    def check_content(cls, v: str) -> str:
        return _validate_non_blank(v, "comment")


class BugCommentResponse(BaseModel):
    id: uuid.UUID
    bug_id: uuid.UUID
    author_id: uuid.UUID
    content: str
    created_at: datetime
    updated_at: datetime
    author: UserSummary


class BugResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_key: str
    project_name: str
    project_color: str
    bug_number: int
    bug_key: str
    title: str
    description: Optional[str]
    status: BugStatus
    severity: BugSeverity
    reporter_id: Optional[uuid.UUID] = None
    reporter: Optional[UserSummary] = None
    resolved_by_id: Optional[uuid.UUID] = None
    resolved_by: Optional[UserSummary] = None
    resolved_at: Optional[datetime] = None
    retested_by_id: Optional[uuid.UUID] = None
    retested_by: Optional[UserSummary] = None
    retested_at: Optional[datetime] = None
    reopened_at: Optional[datetime] = None
    comment_count: int = 0
    created_at: datetime
    updated_at: datetime


class BugDetailResponse(BugResponse):
    comments: list[BugCommentResponse] = []


class BugListResponse(BaseModel):
    bugs: list[BugResponse]
    total_count: int
    open_count: int
    resolved_count: int
    retesting_count: int
