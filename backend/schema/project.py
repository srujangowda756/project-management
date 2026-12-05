import re
import uuid
from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, computed_field, field_validator

from core.storage import profile_keys, signed_url
from model.enum import ProjectRole, ProjectStatus

HEX_COLOR_REGEX = re.compile(r"^#[0-9a-fA-F]{6}$")
PROJECT_KEY_REGEX = re.compile(r"^[A-Z0-9]{2,10}$")


def _validate_color(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    if not HEX_COLOR_REGEX.match(value):
        raise ValueError("color must be a 6-digit hex code like #6366f1")
    return value.lower()


def derive_project_key(name: str) -> str:
    words = re.findall(r"[A-Za-z0-9]+", name.upper())
    if not words:
        return "PROJ"
    if len(words) == 1:
        key = words[0][:4]
    else:
        key = "".join(w[0] for w in words[:5])
    if len(key) < 2:
        key = (key + "PRJ")[:3]
    return key[:10]


class UserSummary(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    profile_photo_id: Optional[uuid.UUID] = Field(default=None, exclude=True)

    @computed_field
    @property
    def profile_photo_thumb_url(self) -> Optional[str]:
        if self.profile_photo_id is None:
            return None
        return signed_url(profile_keys(self.profile_photo_id)[1])

    model_config = {"from_attributes": True}


class LabelCreate(BaseModel):
    model_config = {"extra": "forbid"}

    name: str = Field(min_length=1, max_length=40)
    color: str = "#6366f1"

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("label name cannot be blank")
        return v

    @field_validator("color")
    @classmethod
    def check_color(cls, v: str) -> str:
        return _validate_color(v) or "#6366f1"


class LabelUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    name: Optional[str] = Field(default=None, min_length=1, max_length=40)
    color: Optional[str] = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            raise ValueError("name cannot be null")
        v = v.strip()
        if not v:
            raise ValueError("label name cannot be blank")
        return v

    @field_validator("color")
    @classmethod
    def check_color(cls, v: Optional[str]) -> Optional[str]:
        return _validate_color(v)


class LabelResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    name: str
    color: str

    model_config = {"from_attributes": True}


class ProjectMemberCreate(BaseModel):
    model_config = {"extra": "forbid"}

    user_id: Optional[uuid.UUID] = None
    email: Optional[EmailStr] = None
    role: ProjectRole = ProjectRole.member

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, v: Optional[str]) -> Optional[str]:
        return v.lower() if v else None

    @field_validator("role")
    @classmethod
    def disallow_owner_assign(cls, v: ProjectRole) -> ProjectRole:
        if v == ProjectRole.owner:
            raise ValueError("cannot assign owner role directly")
        return v


class ProjectMemberUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    role: ProjectRole

    @field_validator("role")
    @classmethod
    def disallow_owner_assign(cls, v: ProjectRole) -> ProjectRole:
        if v == ProjectRole.owner:
            raise ValueError("cannot assign owner role directly")
        return v


class ProjectMemberResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    role: ProjectRole
    joined_at: datetime
    user: UserSummary

    model_config = {"from_attributes": True}


class ProjectCreate(BaseModel):
    model_config = {"extra": "forbid"}

    name: str = Field(min_length=1, max_length=150)
    key: Optional[str] = Field(default=None, min_length=2, max_length=10)
    description: Optional[str] = Field(default=None, max_length=4000)
    color: str = "#6366f1"
    status: ProjectStatus = ProjectStatus.active
    due_date: Optional[date] = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("project name cannot be blank")
        return v

    @field_validator("key")
    @classmethod
    def check_key(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip().upper()
        if not PROJECT_KEY_REGEX.match(v):
            raise ValueError("key must be 2-10 uppercase alphanumeric characters")
        return v

    @field_validator("color")
    @classmethod
    def check_color(cls, v: str) -> str:
        return _validate_color(v) or "#6366f1"


class ProjectUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    key: Optional[str] = Field(default=None, min_length=2, max_length=10)
    description: Optional[str] = Field(default=None, max_length=4000)
    color: Optional[str] = None
    status: Optional[ProjectStatus] = None
    due_date: Optional[date] = None

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            raise ValueError("name cannot be null")
        v = v.strip()
        if not v:
            raise ValueError("project name cannot be blank")
        return v

    @field_validator("key")
    @classmethod
    def check_key(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip().upper()
        if not PROJECT_KEY_REGEX.match(v):
            raise ValueError("key must be 2-10 uppercase alphanumeric characters")
        return v

    @field_validator("color")
    @classmethod
    def check_color(cls, v: Optional[str]) -> Optional[str]:
        return _validate_color(v)


class ProjectSummaryResponse(BaseModel):
    id: uuid.UUID
    name: str
    key: str
    description: Optional[str]
    color: str
    status: ProjectStatus
    owner_id: uuid.UUID
    due_date: Optional[date]
    created_at: datetime
    updated_at: datetime
    my_role: ProjectRole
    member_count: int
    is_personal: bool
    task_count: int
    completed_task_count: int
    overdue_task_count: int
    members: list[ProjectMemberResponse] = []
    labels: list[LabelResponse] = []
