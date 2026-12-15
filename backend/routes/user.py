from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.auth import create_access_token, get_current_user
from core.utlity import DUMMY_HASH, verify_password
from database import get_db
from model.user import User
from schema.user import UserLogin, UserResponse

route = APIRouter(prefix="/user", tags=["user"])

INVALID_CREDENTIALS = "invalid email or password"


@route.post("/login")
async def user_login(data: UserLogin, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == data.email))
    user = result.scalars().first()

    if user is None:
        await verify_password(data.password, DUMMY_HASH)
        raise HTTPException(status_code=401, detail=INVALID_CREDENTIALS)

    if not await verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=401, detail=INVALID_CREDENTIALS)

    return {"access_token": create_access_token(user.id), "token_type": "bearer"}


@route.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user
