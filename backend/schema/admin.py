import uuid
from datetime import datetime

from pydantic import BaseModel

from model.enum import Role


class AdminUserResponse(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    role: Role
    created_at: datetime

    model_config = {"from_attributes": True}
