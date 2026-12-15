import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  FolderKanban,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import { api } from '../api'
import {
  formatShortDate,
  formatTimestamp,
  getPriorityMeta,
  getStatusMeta,
  isOverdue,
} from '../constants'
import Avatar from './Avatar'

export default function AdminUsersView({
  currentUser,
  refreshSignal,
  onAddUser,
  onSelectProject,
  onSelectTask,
  onWorkspaceChanged,
  onNotify,
  onConfirm,
}) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedUserId, setSelectedUserId] = useState(null)
  const [userDetail, setUserDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('')

  const fetchUsers = useCallback(async () => {
    return api.adminListUsers({ q: q.trim() || undefined })
  }, [q])

  useEffect(() => {
    let cancelled = false
    fetchUsers()
      .then((data) => {
        if (!cancelled) {
          setUsers(data)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load users')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [fetchUsers, refreshSignal])

  useEffect(() => {
    if (!selectedUserId) return
    let cancelled = false
    api
      .adminGetUser(selectedUserId)
      .then((data) => {
        if (!cancelled) {
          setUserDetail(data)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load user details')
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedUserId, refreshSignal])

  function handleOpenUser(userId) {
    setError('')
    setDetailLoading(true)
    setUserDetail(null)
    setSelectedUserId(userId)
  }

  async function handleCompleteTask(task) {
    setError('')
    try {
      await api.completeTask(task.id)
      if (selectedUserId) {
        const detail = await api.adminGetUser(selectedUserId)
        setUserDetail(detail)
      }
      onWorkspaceChanged?.()
      onNotify?.(`Completed ${task.task_key}`)
    } catch (err) {
      setError(err.message || 'Could not complete task')
      onNotify?.(err.message || 'Could not complete task', 'error')
    }
  }

  async function handleRemoveUser(targetUser) {
    const ok = await onConfirm?.({
      title: 'Remove User',
      message: `Remove user "${targetUser.name}" (${targetUser.email}) from the workspace?`,
      confirmLabel: 'Remove User',
      danger: true,
    })
    if (!ok) return
    setError('')
    try {
      await api.adminRemoveUser(targetUser.id)
      if (selectedUserId === targetUser.id) {
        setSelectedUserId(null)
        setUserDetail(null)
      }
      const data = await fetchUsers()
      setUsers(data)
      onWorkspaceChanged?.()
      onNotify?.(`Removed ${targetUser.name}`, 'info')
    } catch (err) {
      setError(err.message || 'Could not remove user')
      onNotify?.(err.message || 'Could not remove user', 'error')
    }
  }

  const visibleUsers = roleFilter
    ? users.filter((u) => u.role === roleFilter)
    : users

  if (selectedUserId) {
    return (
      <div className="page-container">
        <div className="page-header">
          <div className="detail-header-left">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                setSelectedUserId(null)
                setUserDetail(null)
                setError('')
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
          <div className="loading-box">Loading user details...</div>
        ) : userDetail ? (
          <div className="admin-users-list">
            <section className="panel admin-user-card">
              <div className="admin-user-header">
                <div className="member-info">
                  <Avatar user={userDetail} size={44} />
                  <div>
                    <div className="admin-user-title-row">
                      <strong>{userDetail.name}</strong>
                      <span
                        className={`role-badge ${
                          userDetail.role === 'admin' ? 'owner' : ''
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
                  <span className="stat-pill">Open: {userDetail.open_task_count}</span>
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

              <div className="admin-user-section">
                <div className="drawer-section-title">
                  <FolderKanban size={13} />
                  <span>Projects Working On ({userDetail.projects.length})</span>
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
                          ({proj.open_task_count} open / {proj.completed_task_count} done)
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="admin-user-section">
                <div className="drawer-section-title">
                  <span>Assigned Tasks ({userDetail.tasks.length})</span>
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
                          const st = getStatusMeta(task.status)
                          const pri = getPriorityMeta(task.priority)
                          const done = task.status === 'done'
                          const overdue = isOverdue(task.due_date, task.status)
                          return (
                            <tr key={task.id}>
                              <td>
                                <button
                                  type="button"
                                  className="table-task-link"
                                  onClick={() => onSelectTask(task.id)}
                                >
                                  <span className="task-key">{task.task_key}</span>
                                  <span>{task.title}</span>
                                </button>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="project-chip"
                                  onClick={() => onSelectProject(task.project_id)}
                                >
                                  <span
                                    className="project-dot"
                                    style={{ backgroundColor: task.project_color }}
                                  />
                                  <span>{task.project_name}</span>
                                </button>
                              </td>
                              <td>
                                <span className="status-chip" style={{ color: st.color }}>
                                  {st.label}
                                </span>
                              </td>
                              <td>
                                <span className="priority-pill" style={{ color: pri.color }}>
                                  {pri.label}
                                </span>
                              </td>
                              <td>
                                {done && task.completed_at ? (
                                  <span className="completed-chip">
                                    Completed {formatTimestamp(task.completed_at)}
                                  </span>
                                ) : task.due_date ? (
                                  <span className={`due-chip ${overdue ? 'overdue' : ''}`}>
                                    Due {formatShortDate(task.due_date)}
                                  </span>
                                ) : (
                                  <span className="muted-sm">—</span>
                                )}
                              </td>
                              <td>
                                {!done ? (
                                  <button
                                    type="button"
                                    className="btn-secondary btn-sm complete-btn"
                                    onClick={() => handleCompleteTask(task)}
                                  >
                                    <CheckCircle2 size={13} />
                                    <span>Complete</span>
                                  </button>
                                ) : (
                                  <span className="muted-sm">Done</span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Team &amp; Users</h1>
          <p className="muted">
            Click a user to view the projects they are working on, their tasks, and completion
            dates.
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
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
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
                  <th>Joined</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleUsers.map((u) => (
                  <tr key={u.id} className="user-dir-row">
                    <td>
                      <button
                        type="button"
                        className="user-dir-link"
                        onClick={() => handleOpenUser(u.id)}
                      >
                        <Avatar user={u} size={30} />
                        <span>{u.name}</span>
                        {u.id === currentUser.id && <span className="muted-sm">(you)</span>}
                      </button>
                    </td>
                    <td>
                      <span className="muted-sm">{u.email}</span>
                    </td>
                    <td>
                      <span className={`role-badge ${u.role === 'admin' ? 'owner' : ''}`}>
                        {u.role}
                      </span>
                    </td>
                    <td>
                      <span className="muted-sm">{formatTimestamp(u.created_at)}</span>
                    </td>
                    <td>
                      <div className="user-dir-actions">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => handleOpenUser(u.id)}
                        >
                          <span>View Details</span>
                          <ChevronRight size={14} />
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            className="btn-icon danger xs"
                            onClick={() => handleRemoveUser(u)}
                            title="Remove user"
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
    </div>
  )
}
