import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field

from model.enum import ProjectStatus, Role
from schema.task import TaskResponse


class AdminUserResponse(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    role: Role
    created_at: datetime
    project_count: int = 0
    total_task_count: int = 0
    open_task_count: int = 0
    completed_task_count: int = 0
    overdue_task_count: int = 0
    completed_last_30d: int = 0
    completion_rate: float = 0.0
    on_time_rate: Optional[float] = None

    model_config = {"from_attributes": True}


class AdminUserPerformanceSummary(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    role: Role
    project_count: int = 0
    total_task_count: int = 0
    open_task_count: int = 0
    completed_task_count: int = 0
    overdue_task_count: int = 0
    completed_last_30d: int = 0
    completion_rate: float = 0.0
    on_time_rate: Optional[float] = None
    avg_completion_hours: Optional[float] = None


class AdminUserAnalytics(BaseModel):
    completion_rate: float = 0.0
    on_time_count: int = 0
    late_count: int = 0
    on_time_rate: Optional[float] = None
    due_soon_count: int = 0
    completed_last_7d: int = 0
    completed_last_30d: int = 0
    avg_completion_hours: Optional[float] = None
    tasks_by_status: dict[str, int] = Field(default_factory=dict)
    tasks_by_priority: dict[str, int] = Field(default_factory=dict)


class AdminUserActivityResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    action: str
    entity_type: Optional[str] = None
    entity_id: Optional[uuid.UUID] = None
    entity_key: Optional[str] = None
    summary: str
    ip_address: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AdminUserActivityListResponse(BaseModel):
    activities: list[AdminUserActivityResponse]
    total_count: int


class AdminUserProjectSummary(BaseModel):
    id: uuid.UUID
    name: str
    key: str
    color: str
    status: ProjectStatus
    task_count: int
    open_task_count: int
    completed_task_count: int


class AdminUserDetailResponse(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    role: Role
    created_at: datetime
    total_task_count: int
    open_task_count: int
    completed_task_count: int
    overdue_task_count: int
    analytics: AdminUserAnalytics = Field(default_factory=AdminUserAnalytics)
    team_performance: list[AdminUserPerformanceSummary] = []
    projects: list[AdminUserProjectSummary] = []
    tasks: list[TaskResponse] = []
    activities: list[AdminUserActivityResponse] = []
    total_activity_count: int = 0
