import logging
import uuid
from typing import Optional

import boto3
from botocore.config import Config
from fastapi import HTTPException
from fastapi.concurrency import run_in_threadpool

from core.config import settings

logger = logging.getLogger(__name__)
_client = None


def is_s3_configured() -> bool:
    return all(
        [
            settings.S3_ENDPOINT,
            settings.S3_ACCESS_KEY,
            settings.S3_SECRET_ACCESS_KEY,
            settings.S3_BUCKET,
            settings.S3_REGION,
        ]
    )


def _get_client():
    global _client
    if not is_s3_configured():
        raise HTTPException(
            status_code=503,
            detail="object storage is not configured",
        )
    if _client is None:
        _client = boto3.client(
            "s3",
            endpoint_url=settings.S3_ENDPOINT,
            aws_access_key_id=settings.S3_ACCESS_KEY,
            aws_secret_access_key=settings.S3_SECRET_ACCESS_KEY,
            region_name=settings.S3_REGION,
            config=Config(signature_version="s3v4"),
        )
    return _client


def profile_keys(photo_id: uuid.UUID) -> tuple[str, str]:
    return f"profiles/{photo_id}.webp", f"profiles/{photo_id}_thumb.webp"


def _put(key: str, data: bytes) -> None:
    _get_client().put_object(
        Bucket=settings.S3_BUCKET, Key=key, Body=data, ContentType="image/webp"
    )


def _delete(keys: list[str]) -> None:
    client = _get_client()
    for key in keys:
        client.delete_object(Bucket=settings.S3_BUCKET, Key=key)


async def upload_bytes(key: str, data: bytes) -> None:
    await run_in_threadpool(_put, key, data)


async def delete_keys(keys: list[str]) -> None:
    if not is_s3_configured():
        logger.debug("Skipping delete_keys because S3 is not configured")
        return
    await run_in_threadpool(_delete, keys)


def signed_url(key: str) -> Optional[str]:
    if not is_s3_configured():
        return None
    # local computation, no network call
    return _get_client().generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.S3_BUCKET, "Key": key},
        ExpiresIn=settings.SIGNED_URL_EXPIRE_SECONDS,
    )

