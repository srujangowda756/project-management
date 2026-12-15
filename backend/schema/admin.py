import uuid
from datetime import datetime

from pydantic import BaseModel

from model.enum import ProjectStatus, Role
from schema.task import TaskResponse


class AdminUserResponse(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    role: Role
    created_at: datetime

    model_config = {"from_attributes": True}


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
    open_task_count: int
    completed_task_count: int
    overdue_task_count: int
    projects: list[AdminUserProjectSummary] = []
    tasks: list[TaskResponse] = []
