import uuid
from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from model.enum import TaskPriority, TaskStatus
from schema.project import LabelResponse, ProjectSummaryResponse, UserSummary


class ChecklistItemCreate(BaseModel):
    model_config = {"extra": "forbid"}

    title: str = Field(min_length=1, max_length=200)

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("checklist item title cannot be blank")
        return v


class ChecklistItemUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    title: Optional[str] = Field(default=None, min_length=1, max_length=200)
    is_completed: Optional[bool] = None
    position: Optional[int] = Field(default=None, ge=0)

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        v = v.strip()
        if not v:
            raise ValueError("checklist item title cannot be blank")
        return v


class ChecklistItemResponse(BaseModel):
    id: uuid.UUID
    task_id: uuid.UUID
    title: str
    is_completed: bool
    position: int
    created_at: datetime

    model_config = {"from_attributes": True}


class CommentCreate(BaseModel):
    model_config = {"extra": "forbid"}

    content: str = Field(min_length=1, max_length=4000)

    @field_validator("content")
    @classmethod
    def strip_content(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("comment cannot be blank")
        return v


class CommentResponse(BaseModel):
    id: uuid.UUID
    task_id: uuid.UUID
    author_id: uuid.UUID
    content: str
    created_at: datetime
    updated_at: datetime
    author: UserSummary

    model_config = {"from_attributes": True}


class TaskCreate(BaseModel):
    model_config = {"extra": "forbid"}

    title: str = Field(min_length=1, max_length=250)
    description: Optional[str] = Field(default=None, max_length=8000)
    status: TaskStatus = TaskStatus.todo
    priority: TaskPriority = TaskPriority.medium
    due_date: Optional[date] = None
    assignee_id: Optional[uuid.UUID] = None
    label_ids: list[uuid.UUID] = []

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("task title cannot be blank")
        return v


class TaskUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    title: Optional[str] = Field(default=None, min_length=1, max_length=250)
    description: Optional[str] = Field(default=None, max_length=8000)
    status: Optional[TaskStatus] = None
    priority: Optional[TaskPriority] = None
    position: Optional[int] = Field(default=None, ge=0)
    due_date: Optional[date] = None
    assignee_id: Optional[uuid.UUID] = None
    label_ids: Optional[list[uuid.UUID]] = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            raise ValueError("title cannot be null")
        v = v.strip()
        if not v:
            raise ValueError("task title cannot be blank")
        return v


class TaskMove(BaseModel):
    model_config = {"extra": "forbid"}

    status: TaskStatus
    position: int = Field(default=0, ge=0)


class TaskResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    project_key: str
    project_name: str
    project_color: str
    task_number: int
    task_key: str
    title: str
    description: Optional[str]
    status: TaskStatus
    priority: TaskPriority
    position: int
    due_date: Optional[date]
    assignee_id: Optional[uuid.UUID]
    assignee_time: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    creator_id: uuid.UUID
    assignee: Optional[UserSummary] = None
    creator: UserSummary
    labels: list[LabelResponse] = []
    checklist_items: list[ChecklistItemResponse] = []
    checklist_total: int = 0
    checklist_done: int = 0
    comment_count: int = 0
    created_at: datetime
    updated_at: datetime


class TaskDetailResponse(TaskResponse):
    comments: list[CommentResponse] = []


class DashboardSummaryResponse(BaseModel):
    total_projects: int
    active_projects: int
    total_tasks: int
    my_open_tasks: int
    overdue_tasks: int
    due_soon_tasks: int
    completed_tasks: int
    tasks_by_status: dict[str, int]
    tasks_by_priority: dict[str, int]
    my_tasks: list[TaskResponse]
    recent_projects: list[ProjectSummaryResponse]
