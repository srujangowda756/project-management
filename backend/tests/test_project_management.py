import os
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


@pytest_asyncio.fixture
async def test_ctx(tmp_path):
    db_file = tmp_path / "test_pm.db"
    os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    from sqlalchemy import event
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
    from database import Base, get_db
    import model.audit_log  # noqa: F401
    import model.project  # noqa: F401
    import model.task  # noqa: F401
    import model.user  # noqa: F401
    from main import app

    test_engine = create_async_engine(f"sqlite+aiosqlite:///{db_file.as_posix()}")

    @event.listens_for(test_engine.sync_engine, "connect")
    def _pragma(dbapi_connection, _):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    TestSessionLocal = async_sessionmaker(
        bind=test_engine, class_=AsyncSession, expire_on_commit=False, autoflush=False
    )

    async def override_get_db():
        async with TestSessionLocal() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        ) as ac:
            yield ac, TestSessionLocal
    finally:
        app.dependency_overrides.clear()
        await test_engine.dispose()


async def _bootstrap_admin(
    client: AsyncClient,
    session_factory,
    name: str,
    email: str,
    password: str = "StrongPass123",
) -> tuple[dict, dict]:
    from core.utlity import hash_password
    from model.enum import Role
    from model.user import User

    async with session_factory() as db:
        admin = User(
            name=name,
            email=email.lower(),
            password_hash=await hash_password(password),
            role=Role.admin,
        )
        db.add(admin)
        await db.commit()
        await db.refresh(admin)

    login = await client.post("/user/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    me = (await client.get("/user/me", headers=headers)).json()
    return me, headers


async def _admin_create_and_login(
    client: AsyncClient,
    admin_headers: dict,
    name: str,
    email: str,
    role: str = "user",
    password: str = "StrongPass123",
) -> tuple[dict, dict]:
    reg = await client.post(
        "/admin/add-new-user",
        headers=admin_headers,
        json={"name": name, "email": email, "password": password, "role": role},
    )
    assert reg.status_code == 201, reg.text
    assert "password_hash" not in reg.json()
    login = await client.post("/user/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    return reg.json(), {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_company_project_and_admin_task_workflow(test_ctx):
    client, session_factory = test_ctx
    alice, alice_hdr = await _bootstrap_admin(
        client, session_factory, "Alice Admin", "alice@example.com"
    )
    bob, bob_hdr = await _admin_create_and_login(
        client, alice_hdr, "Bob Member", "bob@example.com"
    )
    carol, carol_hdr = await _admin_create_and_login(
        client, alice_hdr, "Carol Viewer", "carol@example.com"
    )

    # Non-admin cannot add or remove users
    denied_add = await client.post(
        "/admin/add-new-user",
        headers=bob_hdr,
        json={"name": "Nope", "email": "nope@example.com", "password": "StrongPass123"},
    )
    assert denied_add.status_code == 403

    denied_del_user = await client.post(
        f"/admin/remove-user?id={carol['id']}", headers=bob_hdr
    )
    assert denied_del_user.status_code == 403

    # Non-admin cannot create projects
    bob_proj_denied = await client.post(
        "/projects",
        headers=bob_hdr,
        json={"name": "Unauthorized Project"},
    )
    assert bob_proj_denied.status_code == 403

    # Admin creates a company project
    res = await client.post(
        "/projects",
        headers=alice_hdr,
        json={"name": "Website Redesign", "color": "#10b981"},
    )
    assert res.status_code == 201, res.text
    project = res.json()
    assert project["key"] == "WR"
    assert "is_personal" not in project
    assert "owner_id" not in project
    assert project["my_role"] == "owner"
    pid = project["id"]

    # Non-admin cannot edit project settings
    bob_patch_proj_denied = await client.patch(
        f"/projects/{pid}",
        headers=bob_hdr,
        json={"name": "Hacked Name"},
    )
    assert bob_patch_proj_denied.status_code == 403

    # Bob sees the project right away
    bob_projects = await client.get("/projects", headers=bob_hdr)
    assert bob_projects.status_code == 200
    assert len(bob_projects.json()) == 1
    assert bob_projects.json()[0]["id"] == pid

    # Search users
    search = await client.get("/projects/users/search?q=bob", headers=alice_hdr)
    assert search.status_code == 200
    assert len(search.json()) == 1
    assert search.json()[0]["id"] == bob["id"]

    # Add Carol explicitly as viewer (read-only)
    add_carol = await client.post(
        f"/projects/{pid}/members",
        headers=alice_hdr,
        json={"user_id": carol["id"], "role": "viewer"},
    )
    assert add_carol.status_code == 201, add_carol.text

    # Non-admin (Bob) and Viewer (Carol) cannot create tasks
    bob_create_denied = await client.post(
        f"/projects/{pid}/tasks",
        headers=bob_hdr,
        json={"title": "Unauthorized task"},
    )
    assert bob_create_denied.status_code == 403

    carol_create_denied = await client.post(
        f"/projects/{pid}/tasks",
        headers=carol_hdr,
        json={"title": "Viewer task"},
    )
    assert carol_create_denied.status_code == 403

    # Admin creates a label and two tasks, assigning t1 to Bob
    lbl_res = await client.post(
        f"/projects/{pid}/labels",
        headers=alice_hdr,
        json={"name": "Frontend", "color": "#3b82f6"},
    )
    assert lbl_res.status_code == 201, lbl_res.text
    lbl_id = lbl_res.json()["id"]

    yesterday = (date.today() - timedelta(days=1)).isoformat()
    t1_res = await client.post(
        f"/projects/{pid}/tasks",
        headers=alice_hdr,
        json={
            "title": "Build Kanban UI",
            "priority": "high",
            "status": "todo",
            "due_date": yesterday,
            "assignee_id": bob["id"],
            "label_ids": [lbl_id],
        },
    )
    assert t1_res.status_code == 201, t1_res.text
    t1 = t1_res.json()
    assert t1["task_key"] == "WR-1"
    assert t1["assignee_id"] == bob["id"]
    assert t1["assignee_time"] is not None
    assert t1["labels"][0]["name"] == "Frontend"

    t2_res = await client.post(
        f"/projects/{pid}/tasks",
        headers=alice_hdr,
        json={"title": "Write API docs", "priority": "low", "status": "todo"},
    )
    assert t2_res.status_code == 201
    t2 = t2_res.json()
    assert t2["task_key"] == "WR-2"
    assert t2["assignee_time"] is None

    # Non-admin cannot reassign a task to someone else or delete a task
    bob_assign_denied = await client.patch(
        f"/tasks/{t1['id']}",
        headers=bob_hdr,
        json={"assignee_id": carol["id"]},
    )
    assert bob_assign_denied.status_code == 403

    bob_delete_denied = await client.delete(f"/tasks/{t1['id']}", headers=bob_hdr)
    assert bob_delete_denied.status_code == 403

    # Non-admin member (Bob) can move task status, update checklist, and comment
    move_res = await client.patch(
        f"/tasks/{t1['id']}/move",
        headers=bob_hdr,
        json={"status": "in_progress", "position": 0},
    )
    assert move_res.status_code == 200
    assert move_res.json()["status"] == "in_progress"

    chk = await client.post(
        f"/tasks/{t1['id']}/checklist",
        headers=bob_hdr,
        json={"title": "Add drag and drop"},
    )
    assert chk.status_code == 201
    chk_id = chk.json()["id"]

    chk_toggle = await client.patch(
        f"/tasks/{t1['id']}/checklist/{chk_id}",
        headers=bob_hdr,
        json={"is_completed": True},
    )
    assert chk_toggle.status_code == 200
    assert chk_toggle.json()["is_completed"] is True

    cmt = await client.post(
        f"/tasks/{t1['id']}/comments",
        headers=bob_hdr,
        json={"content": "Working on the board columns now."},
    )
    assert cmt.status_code == 201

    detail = await client.get(f"/tasks/{t1['id']}", headers=carol_hdr)
    assert detail.status_code == 200
    assert detail.json()["checklist_total"] == 1
    assert detail.json()["checklist_done"] == 1
    assert detail.json()["comment_count"] == 1
    assert len(detail.json()["comments"]) == 1

    # Filter overdue tasks
    overdue = await client.get(f"/projects/{pid}/tasks?overdue=true", headers=alice_hdr)
    assert overdue.status_code == 200
    assert [x["id"] for x in overdue.json()] == [t1["id"]]

    # Admin clears due_date and assignee_id via PATCH
    clear_res = await client.patch(
        f"/tasks/{t1['id']}",
        headers=alice_hdr,
        json={"due_date": None, "assignee_id": None},
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["due_date"] is None
    assert clear_res.json()["assignee_id"] is None
    assert clear_res.json()["assignee_time"] is None

    # Admin deletes task t2
    del_task_ok = await client.delete(f"/tasks/{t2['id']}", headers=alice_hdr)
    assert del_task_ok.status_code == 204

    # Dashboard check
    dash = await client.get("/projects/dashboard", headers=alice_hdr)
    assert dash.status_code == 200
    assert dash.json()["total_projects"] == 1
    assert dash.json()["total_tasks"] == 1

    # Member cannot delete project, only owner can
    del_denied = await client.delete(f"/projects/{pid}", headers=bob_hdr)
    assert del_denied.status_code == 403

    del_ok = await client.delete(f"/projects/{pid}", headers=alice_hdr)
    assert del_ok.status_code == 204


@pytest.mark.asyncio
async def test_task_filters_my_tasks_and_admin_user_removal(test_ctx):
    client, session_factory = test_ctx
    alice, alice_hdr = await _bootstrap_admin(
        client, session_factory, "Alice Admin", "alice2@example.com"
    )
    bob, bob_hdr = await _admin_create_and_login(
        client, alice_hdr, "Bob Member", "bob2@example.com"
    )

    p1 = (
        await client.post("/projects", headers=alice_hdr, json={"name": "Alpha App"})
    ).json()
    p2 = (
        await client.post("/projects", headers=alice_hdr, json={"name": "Beta Ops"})
    ).json()

    # Label from p2 cannot be attached to a task in p1
    p2_lbl = (
        await client.post(
            f"/projects/{p2['id']}/labels",
            headers=alice_hdr,
            json={"name": "Backend", "color": "#ef4444"},
        )
    ).json()

    bad_lbl = await client.post(
        f"/projects/{p1['id']}/tasks",
        headers=alice_hdr,
        json={"title": "Invalid label", "label_ids": [p2_lbl["id"]]},
    )
    assert bad_lbl.status_code == 400

    # Admin can assign any company user directly; unknown UUID fails
    assigned_bob = await client.post(
        f"/projects/{p1['id']}/tasks",
        headers=alice_hdr,
        json={
            "title": "Cross-company task",
            "priority": "urgent",
            "assignee_id": bob["id"],
        },
    )
    assert assigned_bob.status_code == 201
    t_bob = assigned_bob.json()

    bad_assignee = await client.post(
        f"/projects/{p1['id']}/tasks",
        headers=alice_hdr,
        json={
            "title": "Unknown assignee",
            "assignee_id": "00000000-0000-0000-0000-000000000000",
        },
    )
    assert bad_assignee.status_code == 400

    await client.post(
        f"/projects/{p1['id']}/tasks",
        headers=alice_hdr,
        json={"title": "Backlog item", "priority": "low"},
    )

    my_tasks = await client.get("/tasks/my?priority=urgent", headers=bob_hdr)
    assert my_tasks.status_code == 200
    assert [t["id"] for t in my_tasks.json()] == [t_bob["id"]]

    unassigned = await client.get(
        f"/projects/{p1['id']}/tasks?unassigned=true", headers=alice_hdr
    )
    assert unassigned.status_code == 200
    assert len(unassigned.json()) == 1
    assert unassigned.json()[0]["title"] == "Backlog item"

    # Non-admin cannot access admin overview endpoints
    assert (await client.get("/admin/users", headers=bob_hdr)).status_code == 403
    assert (await client.get("/admin/tasks", headers=bob_hdr)).status_code == 403

    # Bob completes his assigned task via POST /tasks/{id}/complete
    comp_res = await client.post(
        f"/tasks/{t_bob['id']}/complete", headers=bob_hdr
    )
    assert comp_res.status_code == 200
    assert comp_res.json()["status"] == "done"
    assert comp_res.json()["completed_at"] is not None

    # After completing, Bob no longer sees it in /tasks/my, project tasks, or /tasks/{id}
    bob_my_after = await client.get("/tasks/my", headers=bob_hdr)
    assert bob_my_after.status_code == 200
    assert bob_my_after.json() == []

    bob_proj_tasks = await client.get(
        f"/projects/{p1['id']}/tasks", headers=bob_hdr
    )
    assert bob_proj_tasks.status_code == 200
    assert all(t["id"] != t_bob["id"] for t in bob_proj_tasks.json())

    bob_task_detail = await client.get(f"/tasks/{t_bob['id']}", headers=bob_hdr)
    assert bob_task_detail.status_code == 404

    # Admin still sees the completed task with completed_at in project tasks, /admin/tasks, and /admin/users
    admin_done_tasks = await client.get(
        "/admin/tasks?completion=completed", headers=alice_hdr
    )
    assert admin_done_tasks.status_code == 200
    assert [t["id"] for t in admin_done_tasks.json()] == [t_bob["id"]]
    assert admin_done_tasks.json()[0]["completed_at"] is not None

    admin_users = await client.get("/admin/users", headers=alice_hdr)
    assert admin_users.status_code == 200
    bob_entry = next(u for u in admin_users.json() if u["id"] == bob["id"])
    assert bob_entry["name"] == "Bob Member"
    assert "tasks" not in bob_entry

    # Single-user admin detail endpoint + 404/403 checks
    bob_detail = await client.get(f"/admin/users/{bob['id']}", headers=alice_hdr)
    assert bob_detail.status_code == 200
    assert bob_detail.json()["id"] == bob["id"]
    assert bob_detail.json()["completed_task_count"] == 1
    assert bob_detail.json()["open_task_count"] == 0
    assert bob_detail.json()["tasks"][0]["completed_at"] is not None
    assert [p["id"] for p in bob_detail.json()["projects"]] == [p1["id"]]
    assert (await client.get(f"/admin/users/{bob['id']}", headers=bob_hdr)).status_code == 403
    assert (
        await client.get(
            "/admin/users/00000000-0000-0000-0000-000000000000", headers=alice_hdr
        )
    ).status_code == 404

    # Admin cannot remove themselves
    rem_self = await client.post(
        f"/admin/remove-user?id={alice['id']}", headers=alice_hdr
    )
    assert rem_self.status_code == 400

    # Admin remove user removes Bob and returns 404 on repeat
    rem_ok = await client.post(
        f"/admin/remove-user?id={bob['id']}", headers=alice_hdr
    )
    assert rem_ok.status_code == 200
    rem_missing = await client.post(
        f"/admin/remove-user?id={bob['id']}", headers=alice_hdr
    )
    assert rem_missing.status_code == 404
