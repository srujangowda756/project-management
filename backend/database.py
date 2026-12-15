import ssl

from sqlalchemy import event, make_url
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from core.config import settings

def _build_engine():
    url = make_url(settings.DATABASE_URL)

    if url.drivername.startswith("sqlite"):
        if url.drivername == "sqlite":
            url = url.set(drivername="sqlite+aiosqlite")
        sqlite_engine = create_async_engine(url, pool_pre_ping=True)

        @event.listens_for(sqlite_engine.sync_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        return sqlite_engine

    if url.drivername in ("postgres", "postgresql"):
        url = url.set(drivername="postgresql+asyncpg")

    query_params = dict(url.query)
    sslmode = query_params.pop("sslmode", None)
    query_params.pop("channel_binding", None)
    url = url.set(query=query_params)

    connect_args = {}
    is_local = url.host in ("localhost", "127.0.0.1", "::1")
    if sslmode == "disable" or (is_local and sslmode is None):
        connect_args["ssl"] = False
    else:
        connect_args["ssl"] = ssl.create_default_context()

    return create_async_engine(
        url,
        connect_args=connect_args,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
        pool_recycle=300,
    )


engine = _build_engine()


AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with AsyncSessionLocal() as db:
        yield db
