import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from core.utlity import hash_password
from database import get_db
from model.user import User
from schema.admin import AdminUserResponse
from schema.user import UserRegister

route = APIRouter(prefix="/admin", tags=["admin"])


@route.post("/add-new-user", status_code=201, response_model=AdminUserResponse)
async def add_new_user(
    data: UserRegister,
    db: AsyncSession = Depends(get_db),
):
    new_user = User(
        name=data.name,
        email=data.email,
        password_hash=await hash_password(data.password),
    )
    try:
        db.add(new_user)
        await db.commit()
        await db.refresh(new_user)
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=400, detail="email already registered")
    return new_user


@route.post("/remove-user", status_code=200)
async def remove_user(
    id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(delete(User).where(User.id == id))
    if result.rowcount == 0:
        await db.rollback()
        raise HTTPException(status_code=404, detail="user not found")
    await db.commit()
    return {"detail": "user removed", "id": str(id)}
