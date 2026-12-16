from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from core.config import settings
from core.rate_limit import get_client_ip, rate_limiter
from database import Base, engine
import model.activity  # noqa: F401
import model.bug  # noqa: F401
import model.note  # noqa: F401
import model.project  # noqa: F401
import model.task  # noqa: F401
import model.user  # noqa: F401
from routes.admin import route as admin_route
from routes.bug import route as bug_router
from routes.note import route as note_router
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
    description="Company project management backend",
    version="1.0.5",
    lifespan=lifespan,
)

@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    if (
        not settings.RATE_LIMIT_ENABLED
        or request.method == "OPTIONS"
        or request.url.path == "/health"
    ):
        return await call_next(request)

    client_ip = get_client_ip(request)
    window = settings.RATE_LIMIT_WINDOW_SECONDS

    if request.method == "POST" and request.url.path == "/user/login":
        bucket = "login"
        limit = settings.RATE_LIMIT_LOGIN_PER_MINUTE
        detail = "Too many login attempts. Please try again later."
    elif request.method in ("POST", "PUT", "PATCH", "DELETE"):
        bucket = "write"
        limit = settings.RATE_LIMIT_WRITE_PER_MINUTE
        detail = "Too many write requests. Please try again shortly."
    else:
        bucket = "read"
        limit = settings.RATE_LIMIT_API_PER_MINUTE
        detail = "Too many requests. Please try again shortly."

    result = rate_limiter.check(bucket, client_ip, limit, window)
    headers = {
        "X-RateLimit-Limit": str(result.limit),
        "X-RateLimit-Remaining": str(result.remaining),
        "X-RateLimit-Reset": str(result.reset_after),
    }
    if not result.allowed:
        headers["Retry-After"] = str(result.retry_after)
        return JSONResponse(status_code=429, content={"detail": detail}, headers=headers)

    response = await call_next(request)
    for key, val in headers.items():
        response.headers[key] = val
    return response


origins = (
    ["*"]
    if settings.CORS_ORIGINS.strip() == "*"
    else [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
)

app.add_middleware(GZipMiddleware, minimum_size=500)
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
app.include_router(bug_router)
app.include_router(note_router)
