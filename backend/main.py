from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from core.config import settings
from database import Base, engine
import model.audit_log  # noqa: F401
import model.project  # noqa: F401
import model.task  # noqa: F401
import model.user  # noqa: F401
from routes.admin import route as admin_route
from routes.project import route as project_router
from routes.task import route as task_router
from routes.user import route as user_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    if engine.url.drivername.startswith("sqlite"):
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    yield
    await engine.dispose()


app = FastAPI(
    title="Project Management API",
    description="Personal and team project management backend",
    version="1.0.0",
    lifespan=lifespan,
)

origins = (
    ["*"]
    if settings.CORS_ORIGINS.strip() == "*"
    else [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=origins != ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_route():
    return {
        "status": "working",
        "service": "project-management",
    }


app.include_router(user_router)
app.include_router(admin_route)
app.include_router(project_router)
app.include_router(task_router)
