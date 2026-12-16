import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Award,
  Bug,
  CheckCircle2,
  ChevronRight,
  Clock,
  FolderKanban,
  LogIn,
  Search,
  StickyNote,
  Trash2,
  TrendingUp,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "../api";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  formatShortDate,
  formatTimestamp,
  getPriorityMeta,
  getStatusMeta,
  isOverdue,
} from "../constants";
import { useDebouncedValue } from "../useDebouncedValue";
import Avatar from "./Avatar";

const PAGE_SIZE = 30;
const ACTIVITY_PAGE_SIZE = 25;

const ACTIVITY_CATEGORIES = [
  { id: "", label: "All" },
  { id: "auth", label: "Logins" },
  { id: "task", label: "Tasks" },
  { id: "bug", label: "Bugs" },
  { id: "project", label: "Projects" },
  { id: "note", label: "Notes" },
  { id: "user", label: "Users" },
];

function getActivityMeta(entityType) {
  switch (entityType) {
    case "auth":
      return { Icon: LogIn, tone: "auth" };
    case "task":
      return { Icon: CheckCircle2, tone: "task" };
    case "bug":
      return { Icon: Bug, tone: "bug" };
    case "project":
      return { Icon: FolderKanban, tone: "project" };
    case "note":
      return { Icon: StickyNote, tone: "note" };
    default:
      return { Icon: Activity, tone: "default" };
  }
}

function formatActionLabel(action) {
  return (action || "").replace(/_/g, " ");
}

function formatDurationHours(hours) {
  if (hours == null) return "—";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${hours.toFixed(1)}h`;
  return `${(hours / 24).toFixed(1)}d`;
}

export default function AdminUsersView({
  currentUser,
  refreshSignal,
  onAddUser,
  onSelectProject,
  onSelectTask,
  onProjectChanged,
  onUsersChanged,
  onNotify,
  onConfirm,
}) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [userDetail, setUserDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [loadingMoreUserTasks, setLoadingMoreUserTasks] = useState(false);
  const [completingTaskId, setCompletingTaskId] = useState(null);
  const [activityCategory, setActivityCategory] = useState("");
  const [activities, setActivities] = useState([]);
  const [activityTotal, setActivityTotal] = useState(0);
  const [activityLoading, setActivityLoading] = useState(false);
  const [loadingMoreActivities, setLoadingMoreActivities] = useState(false);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 250);
  const [roleFilter, setRoleFilter] = useState("");

  const fetchUsers = useCallback(
    async (offset = 0) => {
      return api.adminListUsers({
        q: debouncedQ.trim() || undefined,
        limit: PAGE_SIZE,
        offset,
      });
    },
    [debouncedQ],
  );

  useEffect(() => {
    let cancelled = false;
    fetchUsers(0)
      .then((data) => {
        if (!cancelled) {
          setUsers(data);
          setHasMore(data.length === PAGE_SIZE);
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Could not load users");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchUsers, refreshSignal]);

  useEffect(() => {
    if (!selectedUserId) return;
    let cancelled = false;
    api
      .adminGetUser(selectedUserId, { task_limit: PAGE_SIZE, task_offset: 0 })
      .then((data) => {
        if (!cancelled) {
          setUserDetail(data);
          setActivities(data.activities || []);
          setActivityTotal(data.total_activity_count ?? 0);
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Could not load user details");
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUserId, refreshSignal]);

  function handleOpenUser(userId) {
    setError("");
    setDetailLoading(true);
    setUserDetail(null);
    setActivityCategory("");
    setActivities([]);
    setActivityTotal(0);
    setSelectedUserId(userId);
  }

  async function handleSelectActivityCategory(categoryId) {
    if (!selectedUserId) return;
    setActivityCategory(categoryId);
    setActivityLoading(true);
    try {
      const data = await api.adminGetUserActivities(selectedUserId, {
        category: categoryId || undefined,
        limit: ACTIVITY_PAGE_SIZE,
        offset: 0,
      });
      setActivities(data.activities || []);
      setActivityTotal(data.total_count ?? 0);
    } catch (err) {
      setError(err.message || "Could not filter activity log");
    } finally {
      setActivityLoading(false);
    }
  }

  async function handleLoadMoreActivities() {
    if (!selectedUserId) return;
    setLoadingMoreActivities(true);
    try {
      const data = await api.adminGetUserActivities(selectedUserId, {
        category: activityCategory || undefined,
        limit: ACTIVITY_PAGE_SIZE,
        offset: activities.length,
      });
      const next = data.activities || [];
      setActivities((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        return [...prev, ...next.filter((a) => !seen.has(a.id))];
      });
      setActivityTotal(data.total_count ?? activityTotal);
    } catch (err) {
      setError(err.message || "Could not load more activity");
    } finally {
      setLoadingMoreActivities(false);
    }
  }

  async function handleCompleteTask(task) {
    setCompletingTaskId(task.id);
    setError("");
    try {
      await api.completeTask(task.id);
      if (selectedUserId) {
        const limit = Math.min(
          100,
          Math.max(PAGE_SIZE, userDetail?.tasks?.length || PAGE_SIZE),
        );
        const detail = await api.adminGetUser(selectedUserId, {
          task_limit: limit,
          task_offset: 0,
        });
        setUserDetail(detail);
      }
      onProjectChanged?.(task.project_id);
      onNotify?.(`Completed ${task.task_key}`);
    } catch (err) {
      setError(err.message || "Could not complete task");
      onNotify?.(err.message || "Could not complete task", "error");
    } finally {
      setCompletingTaskId(null);
    }
  }

  async function handleRemoveUser(targetUser) {
    const ok = await onConfirm?.({
      title: "Remove User",
      message: `Remove user "${targetUser.name}" (${targetUser.email}) from the workspace?`,
      confirmLabel: "Remove User",
      danger: true,
    });
    if (!ok) return;
    setError("");
    try {
      await api.adminRemoveUser(targetUser.id);
      if (selectedUserId === targetUser.id) {
        setSelectedUserId(null);
        setUserDetail(null);
      }
      const data = await fetchUsers(0);
      setUsers(data);
      setHasMore(data.length === PAGE_SIZE);
      onUsersChanged?.();
      onNotify?.(`Removed ${targetUser.name}`, "info");
    } catch (err) {
      setError(err.message || "Could not remove user");
      onNotify?.(err.message || "Could not remove user", "error");
    }
  }

  async function handleLoadMoreUsers() {
    setLoadingMore(true);
    try {
      const next = await fetchUsers(users.length);
      setUsers((prev) => {
        const seen = new Set(prev.map((u) => u.id));
        return [...prev, ...next.filter((u) => !seen.has(u.id))];
      });
      setHasMore(next.length === PAGE_SIZE);
    } catch (err) {
      setError(err.message || "Could not load more users");
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleLoadMoreUserTasks() {
    if (!selectedUserId || !userDetail) return;
    setLoadingMoreUserTasks(true);
    try {
      const next = await api.adminGetUser(selectedUserId, {
        task_limit: PAGE_SIZE,
        task_offset: userDetail.tasks.length,
      });
      setUserDetail((prev) => {
        if (!prev) return next;
        const seen = new Set(prev.tasks.map((t) => t.id));
        return {
          ...next,
          tasks: [...prev.tasks, ...next.tasks.filter((t) => !seen.has(t.id))],
        };
      });
    } catch (err) {
      setError(err.message || "Could not load more user tasks");
    } finally {
      setLoadingMoreUserTasks(false);
    }
  }

  const visibleUsers = roleFilter
    ? users.filter((u) => u.role === roleFilter)
    : users;

  if (selectedUserId) {
    const analytics = userDetail?.analytics || {};
    const totalTasks = userDetail?.total_task_count || 0;
    const statusMap = analytics.tasks_by_status || {};
    const priorityMap = analytics.tasks_by_priority || {};
    const teamPerformance = userDetail?.team_performance || [];
    const activeTeam = teamPerformance.filter((m) => m.total_task_count > 0);
    const teamAvgCompletion =
      activeTeam.length > 0
        ? (
            activeTeam.reduce((acc, m) => acc + (m.completion_rate || 0), 0) /
            activeTeam.length
          ).toFixed(1)
        : "0.0";
    const completionDelta =
      userDetail && activeTeam.length > 0
        ? (analytics.completion_rate - Number(teamAvgCompletion)).toFixed(1)
        : null;

    return (
      <div className="page-container">
        <div className="page-header">
          <div className="detail-header-left">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                setSelectedUserId(null);
                setUserDetail(null);
                setError("");
              }}
            >
              <ArrowLeft size={15} />
              <span>Back to Users</span>
            </button>
            {userDetail && (
              <div>
                <h1>{userDetail.name}</h1>
                <p className="muted">{userDetail.email}</p>
              </div>
            )}
          </div>
          {userDetail && userDetail.id !== currentUser.id && (
            <button
              type="button"
              className="btn-danger"
              onClick={() => handleRemoveUser(userDetail)}
            >
              <Trash2 size={15} />
              <span>Remove User</span>
            </button>
          )}
        </div>

        {error && <div className="alert-error">{error}</div>}

        {detailLoading && !userDetail ? (
          <div className="loading-box">Loading user analytics...</div>
        ) : userDetail ? (
          <div className="user-detail-stack">
            <section className="panel admin-user-card">
              <div className="admin-user-header">
                <div className="member-info">
                  <Avatar user={userDetail} size={44} />
                  <div>
                    <div className="admin-user-title-row">
                      <strong>{userDetail.name}</strong>
                      <span
                        className={`role-badge ${
                          userDetail.role === "admin" ? "owner" : ""
                        }`}
                      >
                        {userDetail.role}
                      </span>
                      {userDetail.id === currentUser.id && (
                        <span className="muted-sm">(you)</span>
                      )}
                    </div>
                    <div className="muted-sm">
                      Joined {formatTimestamp(userDetail.created_at)}
                    </div>
                  </div>
                </div>

                <div className="admin-user-stats">
                  <span className="stat-pill">Total: {totalTasks}</span>
                  <span className="stat-pill">
                    Open: {userDetail.open_task_count}
                  </span>
                  <span className="stat-pill done">
                    Completed: {userDetail.completed_task_count}
                  </span>
                  {userDetail.overdue_task_count > 0 && (
                    <span className="stat-pill overdue">
                      Overdue: {userDetail.overdue_task_count}
                    </span>
                  )}
                </div>
              </div>
            </section>

            <div className="kpi-grid kpi-grid-5">
              <div className="kpi-card">
                <div className="kpi-icon kpi-green">
                  <CheckCircle2 size={18} />
                </div>
                <div>
                  <div className="kpi-value">
                    {analytics.completion_rate ?? 0}%
                  </div>
                  <div className="kpi-label">
                    Completion ({userDetail.completed_task_count}/{totalTasks})
                  </div>
                </div>
              </div>

              <div className="kpi-card">
                <div className="kpi-icon kpi-indigo">
                  <Award size={18} />
                </div>
                <div>
                  <div className="kpi-value">
                    {analytics.on_time_rate != null
                      ? `${analytics.on_time_rate}%`
                      : "—"}
                  </div>
                  <div className="kpi-label">
                    On-Time ({analytics.on_time_count ?? 0} on-time ·{" "}
                    {analytics.late_count ?? 0} late)
                  </div>
                </div>
              </div>

              <div className="kpi-card">
                <div className="kpi-icon kpi-sky">
                  <Clock size={18} />
                </div>
                <div>
                  <div className="kpi-value">{userDetail.open_task_count}</div>
                  <div className="kpi-label">
                    Open ({analytics.due_soon_count ?? 0} due in 7d)
                  </div>
                </div>
              </div>

              <div className="kpi-card">
                <div className="kpi-icon kpi-red">
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <div className="kpi-value">
                    {userDetail.overdue_task_count}
                  </div>
                  <div className="kpi-label">Overdue Tasks</div>
                </div>
              </div>

              <div className="kpi-card">
                <div className="kpi-icon kpi-amber">
                  <TrendingUp size={18} />
                </div>
                <div>
                  <div className="kpi-value">
                    {formatDurationHours(analytics.avg_completion_hours)}
                  </div>
                  <div className="kpi-label">
                    Avg Cycle · {analytics.completed_last_30d ?? 0} done (30d)
                  </div>
                </div>
              </div>
            </div>

            <div className="overview-grid">
              <section className="panel">
                <div className="panel-header">
                  <h2>Task Status Breakdown</h2>
                  <span className="muted-sm">
                    {analytics.completed_last_7d ?? 0} completed in 7d
                  </span>
                </div>
                <div className="breakdown-list">
                  {TASK_STATUSES.map((st) => {
                    const count = statusMap[st.id] || 0;
                    const barPct =
                      totalTasks > 0
                        ? Math.round((count / totalTasks) * 100)
                        : 0;
                    return (
                      <div key={st.id} className="breakdown-row">
                        <div className="breakdown-label">
                          <span
                            className="col-dot"
                            style={{ backgroundColor: st.color }}
                          />
                          <span>{st.label}</span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: st.color,
                            }}
                          />
                        </div>
                        <span className="breakdown-count">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="panel">
                <div className="panel-header">
                  <h2>Priority Distribution</h2>
                  <span className="muted-sm">
                    {userDetail.projects.length} projects
                  </span>
                </div>
                <div className="breakdown-list">
                  {TASK_PRIORITIES.map((pri) => {
                    const count = priorityMap[pri.id] || 0;
                    const barPct =
                      totalTasks > 0
                        ? Math.round((count / totalTasks) * 100)
                        : 0;
                    return (
                      <div key={pri.id} className="breakdown-row">
                        <div className="breakdown-label">
                          <span
                            className="col-dot"
                            style={{ backgroundColor: pri.color }}
                          />
                          <span>{pri.label}</span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{
                              width: `${barPct}%`,
                              backgroundColor: pri.color,
                            }}
                          />
                        </div>
                        <span className="breakdown-count">{count}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>

            <section className="panel admin-user-card">
              <div className="admin-user-section">
                <div className="drawer-section-title">
                  <FolderKanban size={13} />
                  <span>
                    Projects Working On ({userDetail.projects.length})
                  </span>
                </div>
                {userDetail.projects.length === 0 ? (
                  <p className="muted-sm">Not assigned to any projects yet.</p>
                ) : (
                  <div className="admin-project-chips">
                    {userDetail.projects.map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        className="project-chip"
                        onClick={() => onSelectProject(proj.id)}
                      >
                        <span
                          className="project-dot"
                          style={{ backgroundColor: proj.color }}
                        />
                        <span>
                          {proj.key} · {proj.name}
                        </span>
                        <span className="muted-sm">
                          ({proj.open_task_count} open /{" "}
                          {proj.completed_task_count} done)
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="admin-user-section">
                <div className="drawer-section-title">
                  <span>
                    Assigned Tasks ({userDetail.tasks.length} of{" "}
                    {userDetail.total_task_count})
                  </span>
                </div>
                {userDetail.tasks.length === 0 ? (
                  <p className="muted-sm">No tasks assigned to this user.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="task-table compact-table">
                      <thead>
                        <tr>
                          <th>Task</th>
                          <th>Project</th>
                          <th>Status</th>
                          <th>Priority</th>
                          <th>Due / Completed</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {userDetail.tasks.map((task) => {
                          const st = getStatusMeta(task.status);
                          const pri = getPriorityMeta(task.priority);
                          const done = task.status === "done";
                          const overdue = isOverdue(task.due_date, task.status);
                          return (
                            <tr key={task.id}>
                              <td>
                                <button
                                  type="button"
                                  className="table-task-link"
                                  onClick={() => onSelectTask(task.id)}
                                >
                                  <span className="task-key">
                                    {task.task_key}
                                  </span>
                                  <span>{task.title}</span>
                                </button>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="project-chip"
                                  onClick={() =>
                                    onSelectProject(task.project_id)
                                  }
                                >
                                  <span
                                    className="project-dot"
                                    style={{
                                      backgroundColor: task.project_color,
                                    }}
                                  />
                                  <span>{task.project_name}</span>
                                </button>
                              </td>
                              <td>
                                <span
                                  className="status-chip"
                                  style={{ color: st.color }}
                                >
                                  {st.label}
                                </span>
                              </td>
                              <td>
                                <span
                                  className="priority-pill"
                                  style={{ color: pri.color }}
                                >
                                  {pri.label}
                                </span>
                              </td>
                              <td>
                                {done && task.completed_at ? (
                                  <span className="completed-chip">
                                    Completed{" "}
                                    {formatTimestamp(task.completed_at)}
                                  </span>
                                ) : task.due_date ? (
                                  <span
                                    className={`due-chip ${overdue ? "overdue" : ""}`}
                                  >
                                    Due {formatShortDate(task.due_date)}
                                  </span>
                                ) : (
                                  <span className="muted-sm">—</span>
                                )}
                              </td>
                              <td>
                                {!done &&
                                task.assignee_id === currentUser.id ? (
                                  <button
                                    type="button"
                                    className="btn-secondary btn-sm complete-btn"
                                    disabled={completingTaskId === task.id}
                                    onClick={() => handleCompleteTask(task)}
                                  >
                                    <CheckCircle2 size={13} />
                                    <span>
                                      {completingTaskId === task.id
                                        ? "Completing..."
                                        : "Complete"}
                                    </span>
                                  </button>
                                ) : done ? (
                                  <span className="muted-sm">Done</span>
                                ) : (
                                  <span className="muted-sm">
                                    Assignee only
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {userDetail.tasks.length < userDetail.total_task_count && (
                  <div className="load-more-row">
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={loadingMoreUserTasks}
                      onClick={handleLoadMoreUserTasks}
                    >
                      {loadingMoreUserTasks ? "Loading..." : "Load more tasks"}
                    </button>
                  </div>
                )}
              </div>
            </section>

            <section className="panel">
              <div className="panel-header panel-header-wrap">
                <div>
                  <h2>User Activity Audit Log ({activityTotal})</h2>
                  <p className="muted-sm no-margin">
                    Admin-only audit trail of sign-ins, task completions, bug
                    updates, and workspace actions.
                  </p>
                </div>
                <div className="panel-header-pills">
                  {ACTIVITY_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id || "all"}
                      type="button"
                      className={`activity-filter-chip ${
                        activityCategory === cat.id ? "active" : ""
                      }`}
                      onClick={() => handleSelectActivityCategory(cat.id)}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {activityLoading ? (
                <div className="loading-box">Loading activity log...</div>
              ) : activities.length === 0 ? (
                <div className="empty-state compact">
                  <Activity size={24} />
                  <p>No audited activity recorded for this filter yet.</p>
                </div>
              ) : (
                <div className="activity-timeline">
                  {activities.map((item) => {
                    const meta = getActivityMeta(item.entity_type);
                    const Icon = meta.Icon;
                    const clickableTask =
                      item.entity_type === "task" && item.entity_id;
                    const clickableProject =
                      item.entity_type === "project" &&
                      item.entity_id &&
                      item.action !== "project_deleted";
                    return (
                      <div key={item.id} className="activity-row">
                        <div className={`activity-icon-badge ${meta.tone}`}>
                          <Icon size={15} />
                        </div>
                        <div className="activity-main">
                          <div className="activity-top-line">
                            <span className="activity-summary">
                              {item.summary}
                            </span>
                            {item.entity_key &&
                              (clickableTask ? (
                                <button
                                  type="button"
                                  className="task-key activity-key-btn"
                                  onClick={() => onSelectTask(item.entity_id)}
                                >
                                  {item.entity_key}
                                </button>
                              ) : clickableProject ? (
                                <button
                                  type="button"
                                  className="task-key activity-key-btn"
                                  onClick={() =>
                                    onSelectProject(item.entity_id)
                                  }
                                >
                                  {item.entity_key}
                                </button>
                              ) : (
                                <span className="task-key">
                                  {item.entity_key}
                                </span>
                              ))}
                          </div>
                          <div className="activity-meta">
                            <span className="activity-action-tag">
                              {formatActionLabel(item.action)}
                            </span>
                            {item.ip_address && (
                              <span className="muted-sm">
                                IP {item.ip_address}
                              </span>
                            )}
                            <span className="muted-sm">
                              {formatTimestamp(item.created_at)}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {activities.length < activityTotal && (
                <div className="load-more-row">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={loadingMoreActivities}
                    onClick={handleLoadMoreActivities}
                  >
                    {loadingMoreActivities
                      ? "Loading..."
                      : "Load more activity"}
                  </button>
                </div>
              )}
            </section>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Team &amp; Users</h1>
          <p className="muted">
            Click a user to view the projects they are working on, their tasks,
            and completion dates.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={onAddUser}>
          <UserPlus size={16} />
          <span>Add User</span>
        </button>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search users by name or email..."
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
        >
          <option value="">All Roles</option>
          <option value="admin">Admin</option>
          <option value="moderator">Moderator</option>
          <option value="user">User</option>
        </select>
      </div>

      {error && <div className="alert-error">{error}</div>}

      <div className="panel">
        {loading && users.length === 0 ? (
          <div className="loading-box">Loading users...</div>
        ) : visibleUsers.length === 0 ? (
          <div className="empty-state">
            <Users size={28} />
            <h3>No matching users</h3>
            <p>Add a user or adjust your search filter.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="task-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Projects</th>
                  <th>Open / Done</th>
                  <th>Overdue</th>
                  <th>Completion</th>
                  <th>On-Time</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visibleUsers.map((u) => (
                  <tr
                    key={u.id}
                    className="clickable-row"
                    onClick={() => handleOpenUser(u.id)}
                  >
                    <td>
                      <button
                        type="button"
                        className="user-dir-link"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenUser(u.id);
                        }}
                      >
                        <Avatar user={u} size={30} />
                        <span>{u.name}</span>
                        {u.id === currentUser.id && (
                          <span className="muted-sm">(you)</span>
                        )}
                      </button>
                    </td>
                    <td className="muted-sm">{u.email}</td>
                    <td>
                      <span
                        className={`role-badge ${u.role === "admin" ? "owner" : ""}`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td>{u.project_count ?? 0}</td>
                    <td className="muted-sm">
                      {u.open_task_count ?? 0} / {u.completed_task_count ?? 0}
                    </td>
                    <td>
                      {u.overdue_task_count > 0 ? (
                        <span className="due-chip overdue">
                          {u.overdue_task_count}
                        </span>
                      ) : (
                        <span className="muted-sm">0</span>
                      )}
                    </td>
                    <td>
                      <div className="perf-rate-cell">
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{
                              width: `${Math.min(100, u.completion_rate || 0)}%`,
                              backgroundColor:
                                u.completion_rate >= 70
                                  ? "#10b981"
                                  : u.completion_rate >= 40
                                    ? "#f59e0b"
                                    : "#6366f1",
                            }}
                          />
                        </div>
                        <span className="perf-rate-pct">
                          {u.completion_rate ?? 0}%
                        </span>
                      </div>
                    </td>
                    <td className="muted-sm">
                      {u.on_time_rate != null ? `${u.on_time_rate}%` : "—"}
                    </td>
                    <td>
                      <div className="user-dir-actions">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenUser(u.id);
                          }}
                        >
                          <span>Details</span>
                          <ChevronRight size={14} />
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            className="btn-icon danger xs"
                            title="Remove user"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveUser(u);
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {hasMore && (
        <div className="load-more-row">
          <button
            type="button"
            className="btn-secondary"
            disabled={loadingMore}
            onClick={handleLoadMoreUsers}
          >
            {loadingMore ? "Loading..." : "Load more users"}
          </button>
        </div>
      )}
    </div>
  );
}
