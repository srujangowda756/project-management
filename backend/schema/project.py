import re
import uuid
from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from model.enum import ProjectStatus

HEX_COLOR_REGEX = re.compile(r"^#[0-9a-fA-F]{6}$")
PROJECT_KEY_REGEX = re.compile(r"^[A-Z0-9]{2,10}$")


def _validate_color(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    if not HEX_COLOR_REGEX.match(value):
        raise ValueError("color must be a 6-digit hex code like #6366f1")
    return value.lower()


def _validate_links(value: Optional[dict[str, str]]) -> Optional[dict[str, str]]:
    if value is None:
        return None
    cleaned: dict[str, str] = {}
    for raw_key, raw_url in value.items():
        k = raw_key.strip()
        u = raw_url.strip()
        if not k:
            raise ValueError("link name cannot be blank")
        if len(k) > 40:
            raise ValueError("link name must be at most 40 characters")
        if not (u.startswith("http://") or u.startswith("https://")):
            raise ValueError(f"link URL for '{k}' must start with http:// or https://")
        cleaned[k] = u
    return cleaned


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

    model_config = {"from_attributes": True}


class ProjectCreate(BaseModel):
    model_config = {"extra": "forbid"}

    name: str = Field(min_length=1, max_length=150)
    key: Optional[str] = Field(default=None, min_length=2, max_length=10)
    description: Optional[str] = Field(default=None, max_length=4000)
    color: Optional[str] = "#6366f1"
    status: ProjectStatus = ProjectStatus.active
    due_date: Optional[date] = None
    links: dict[str, str] = Field(default_factory=dict)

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
    def check_color(cls, v: Optional[str]) -> str:
        return _validate_color(v) or "#6366f1"

    @field_validator("links")
    @classmethod
    def check_links(cls, v: dict[str, str]) -> dict[str, str]:
        return _validate_links(v) or {}


class ProjectUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    key: Optional[str] = Field(default=None, min_length=2, max_length=10)
    description: Optional[str] = Field(default=None, max_length=4000)
    color: Optional[str] = None
    status: Optional[ProjectStatus] = None
    due_date: Optional[date] = None
    links: Optional[dict[str, str]] = None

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

    @field_validator("links")
    @classmethod
    def check_links(cls, v: Optional[dict[str, str]]) -> Optional[dict[str, str]]:
        return _validate_links(v)

class ProjectSummaryResponse(BaseModel):
    id: uuid.UUID
    name: str
    key: str
    description: Optional[str]
    color: str
    status: ProjectStatus
    due_date: Optional[date]
    links: dict[str, str] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime
    task_count: int
    completed_task_count: int
    overdue_task_count: int