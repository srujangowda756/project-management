import uuid
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, computed_field, field_validator

from core.storage import profile_keys, signed_url
from model.enum import Role


class UserRegister(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, v: str) -> str:
        return v.lower()


class UserLogin(BaseModel):
    email: EmailStr
    password: str

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, v: str) -> str:
        return v.lower()


class UserResponse(BaseModel):
    id: uuid.UUID
    name: str
    email: EmailStr
    role: Role
    created_at: datetime
    profile_photo_id: Optional[uuid.UUID] = Field(default=None, exclude=True)

    @computed_field
    @property
    def has_profile_photo(self) -> bool:
        return self.profile_photo_id is not None

    @computed_field
    @property
    def profile_photo_url(self) -> Optional[str]:
        if self.profile_photo_id is None:
            return None
        return signed_url(profile_keys(self.profile_photo_id)[0])

    @computed_field
    @property
    def profile_photo_thumb_url(self) -> Optional[str]:
        if self.profile_photo_id is None:
            return None
        return signed_url(profile_keys(self.profile_photo_id)[1])

    model_config = {"from_attributes": True}


class UserUpdate(BaseModel):
    model_config = {"extra": "forbid"}

    name: Optional[str] = Field(default=None, min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def name_not_null(cls, v):
        if v is None:
            raise ValueError("name cannot be null")
        return v
