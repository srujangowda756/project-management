from fastapi import APIRouter, Depends, HTTPException, File, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from schema.user import UserLogin, UserResponse, UserUpdate
from core.utlity import DUMMY_HASH, verify_password
from database import get_db
from model.user import User
from core.auth import create_access_token, get_current_user
import logging
import uuid
from core.images import process_image, read_limited
from core.storage import delete_keys, profile_keys, upload_bytes

logger = logging.getLogger(__name__)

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

@route.patch("/me", response_model=UserResponse)
async def update_me(
    data: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(current_user, field, value)
    await db.commit()
    await db.refresh(current_user)
    return current_user


@route.put("/me/photo", response_model=UserResponse)
async def upload_photo(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    raw = await read_limited(file)
    full, thumb = await process_image(raw)

    new_id = uuid.uuid4()
    full_key, thumb_key = profile_keys(new_id)
    old_id = current_user.profile_photo_id

    await upload_bytes(full_key, full)
    try:
        await upload_bytes(thumb_key, thumb)
        current_user.profile_photo_id = new_id
        await db.commit()
    except Exception:
        await db.rollback()
        try:
            await delete_keys([full_key, thumb_key])
        except Exception:
            logger.exception("cleanup failed for %s", new_id)
        raise
    await db.refresh(current_user)

    if old_id is not None:
        try:
            await delete_keys(list(profile_keys(old_id)))
        except Exception:
            logger.exception("failed to delete old profile photo %s", old_id)
    return current_user
