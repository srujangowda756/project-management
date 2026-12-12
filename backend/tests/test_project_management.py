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
async def client(tmp_path):
    db_file = tmp_path / "test_pm.db"
    os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    # Reload database/engine if needed or create fresh engine on temp DB
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
    from sqlalchemy import event
    from database import Base, get_db
    import model.user  # noqa: F401
    import model.audit_log  # noqa: F401
    import model.project  # noqa: F401
    import model.task  # noqa: F401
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
            yield ac
    finally:
        app.dependency_overrides.clear()
        await test_engine.dispose()


async def _register_and_login(
    client: AsyncClient, name: str, email: str, password: str = "StrongPass123"
) -> tuple[dict, dict]:
    reg = await client.post(
        "/admin/add-new-user",
        json={"name": name, "email": email, "password": password},
    )
    assert reg.status_code == 201, reg.text
    assert "password_hash" not in reg.json()
    login = await client.post("/user/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    token = login.json()["access_token"]
    return reg.json(), {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_company_project_workflow(client: AsyncClient):
    alice, alice_hdr = await _register_and_login(
        client, "Alice Owner", "alice@example.com"
    )
    bob, bob_hdr = await _register_and_login(
        client, "Bob Member", "bob@example.com"
    )
    carol, carol_hdr = await _register_and_login(
        client, "Carol Viewer", "carol@example.com"
    )

    # Create a company project (key derived automatically)
    res = await client.post(
        "/projects",
        headers=alice_hdr,
        json={"name": "Website Redesign", "color": "#10b981"},
    )
    assert res.status_code == 201, res.text
    project = res.json()
    assert project["key"] == "WR"
    assert "is_personal" not in project
    assert project["my_role"] == "owner"
    pid = project["id"]

    # Bob sees the project right away even before being added to project_members
    bob_projects = await client.get("/projects", headers=bob_hdr)
    assert bob_projects.status_code == 200
    assert len(bob_projects.json()) == 1
    assert bob_projects.json()[0]["id"] == pid
    assert bob_projects.json()[0]["my_role"] == "member"

    # Search users
    search = await client.get("/projects/users/search?q=bob", headers=alice_hdr)
    assert search.status_code == 200
    assert len(search.json()) == 1
    assert search.json()[0]["id"] == bob["id"]

    # Add Carol explicitly as viewer (read-only) and Bob as member
    add_bob = await client.post(
        f"/projects/{pid}/members",
        headers=alice_hdr,
        json={"email": "bob@example.com", "role": "member"},
    )
    assert add_bob.status_code == 201, add_bob.text

    add_carol = await client.post(
        f"/projects/{pid}/members",
        headers=alice_hdr,
        json={"user_id": carol["id"], "role": "viewer"},
    )
    assert add_carol.status_code == 201, add_carol.text

    proj_list = await client.get("/projects", headers=alice_hdr)
    assert proj_list.status_code == 200
    assert len(proj_list.json()) == 1
    assert proj_list.json()[0]["member_count"] == 3

    # Viewer cannot create a task
    denied = await client.post(
        f"/projects/{pid}/tasks",
        headers=carol_hdr,
        json={"title": "Should fail"},
    )
    assert denied.status_code == 403

    # Member creates a label and two tasks
    lbl_res = await client.post(
        f"/projects/{pid}/labels",
        headers=bob_hdr,
        json={"name": "Frontend", "color": "#3b82f6"},
    )
    assert lbl_res.status_code == 201, lbl_res.text
    lbl_id = lbl_res.json()["id"]

    yesterday = (date.today() - timedelta(days=1)).isoformat()
    t1_res = await client.post(
        f"/projects/{pid}/tasks",
        headers=bob_hdr,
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
    assert t1["labels"][0]["name"] == "Frontend"

    t2_res = await client.post(
        f"/projects/{pid}/tasks",
        headers=alice_hdr,
        json={"title": "Write API docs", "priority": "low", "status": "todo"},
    )
    assert t2_res.status_code == 201
    t2 = t2_res.json()
    assert t2["task_key"] == "WR-2"

    # Move t1 on Kanban board to in_progress
    move_res = await client.patch(
        f"/tasks/{t1['id']}/move",
        headers=bob_hdr,
        json={"status": "in_progress", "position": 0},
    )
    assert move_res.status_code == 200
    assert move_res.json()["status"] == "in_progress"

    # Checklist item + toggle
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

    # Comment + detail view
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

    # Clear due_date and assignee_id via PATCH
    clear_res = await client.patch(
        f"/tasks/{t1['id']}",
        headers=alice_hdr,
        json={"due_date": None, "assignee_id": None},
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["due_date"] is None
    assert clear_res.json()["assignee_id"] is None

    # Dashboard check
    dash = await client.get("/projects/dashboard", headers=alice_hdr)
    assert dash.status_code == 200
    assert dash.json()["total_projects"] == 1
    assert "personal_projects" not in dash.json()
    assert dash.json()["total_tasks"] == 2

    # Member cannot delete project, only owner can
    del_denied = await client.delete(f"/projects/{pid}", headers=bob_hdr)
    assert del_denied.status_code == 403

    del_ok = await client.delete(f"/projects/{pid}", headers=alice_hdr)
    assert del_ok.status_code == 204


@pytest.mark.asyncio
async def test_task_filters_my_tasks_and_isolation(client: AsyncClient):
    alice, alice_hdr = await _register_and_login(
        client, "Alice", "alice2@example.com"
    )
    bob, bob_hdr = await _register_and_login(
        client, "Bob", "bob2@example.com"
    )

    p1 = (
        await client.post("/projects", headers=alice_hdr, json={"name": "Alpha App"})
    ).json()
    p2 = (
        await client.post("/projects", headers=bob_hdr, json={"name": "Beta Ops"})
    ).json()

    # Label from p2 cannot be attached to a task in p1
    p2_lbl = (
        await client.post(
            f"/projects/{p2['id']}/labels",
            headers=bob_hdr,
            json={"name": "Backend", "color": "#ef4444"},
        )
    ).json()

    bad_lbl = await client.post(
        f"/projects/{p1['id']}/tasks",
        headers=alice_hdr,
        json={"title": "Invalid label", "label_ids": [p2_lbl["id"]]},
    )
    assert bad_lbl.status_code == 400

    # Any company user (Bob) can be assigned directly, while unknown UUIDs fail
    assigned_bob = await client.post(
        f"/projects/{p1['id']}/tasks",
        headers=alice_hdr,
        json={"title": "Cross-company task", "assignee_id": bob["id"]},
    )
    assert assigned_bob.status_code == 201

    bad_assignee = await client.post(
        f"/projects/{p1['id']}/tasks",
        headers=alice_hdr,
        json={
            "title": "Unknown assignee",
            "assignee_id": "00000000-0000-0000-0000-000000000000",
        },
    )
    assert bad_assignee.status_code == 400

    # Alice creates assigned & unassigned tasks
    t_mine = (
        await client.post(
            f"/projects/{p1['id']}/tasks",
            headers=alice_hdr,
            json={
                "title": "Urgent fix",
                "priority": "urgent",
                "assignee_id": alice["id"],
            },
        )
    ).json()
    await client.post(
        f"/projects/{p1['id']}/tasks",
        headers=alice_hdr,
        json={"title": "Backlog item", "priority": "low"},
    )

    my_tasks = await client.get("/tasks/my?priority=urgent", headers=alice_hdr)
    assert my_tasks.status_code == 200
    assert [t["id"] for t in my_tasks.json()] == [t_mine["id"]]

    unassigned = await client.get(
        f"/projects/{p1['id']}/tasks?unassigned=true", headers=alice_hdr
    )
    assert unassigned.status_code == 200
    assert len(unassigned.json()) == 1
    assert unassigned.json()[0]["title"] == "Backlog item"

    # Bob sees Alice's project in company-wide listing & detail
    bob_view = await client.get(f"/projects/{p1['id']}", headers=bob_hdr)
    assert bob_view.status_code == 200
    assert bob_view.json()["id"] == p1["id"]

    # Admin remove user removes Bob and returns 404 on repeat
    rem_ok = await client.post(f"/admin/remove-user?id={bob['id']}")
    assert rem_ok.status_code == 200
    rem_missing = await client.post(f"/admin/remove-user?id={bob['id']}")
    assert rem_missing.status_code == 404
