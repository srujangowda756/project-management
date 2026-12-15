import { useCallback, useEffect, useState } from 'react'
import { Calendar, CheckCircle2, ListChecks, Search } from 'lucide-react'
import { api } from '../api'
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  formatShortDate,
  formatTimestamp,
  getPriorityMeta,
  isOverdue,
} from '../constants'
import Avatar from './Avatar'

export default function AdminTasksView({
  projects,
  companyUsers,
  refreshSignal,
  onSelectTask,
  onSelectProject,
  onWorkspaceChanged,
  onNotify,
}) {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [completion, setCompletion] = useState('') // '' | 'active' | 'completed'
  const [projectId, setProjectId] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [q, setQ] = useState('')

  const fetchTasks = useCallback(async () => {
    const params = {
      completion: completion || undefined,
      project_id: projectId || undefined,
      status: status || undefined,
      priority: priority || undefined,
      q: q.trim() || undefined,
    }
    if (assigneeFilter === '__unassigned__') {
      params.unassigned = true
    } else if (assigneeFilter) {
      params.assignee_id = assigneeFilter
    }
    return api.adminListTasks(params)
  }, [completion, projectId, assigneeFilter, status, priority, q])

  useEffect(() => {
    let cancelled = false
    fetchTasks()
      .then((data) => {
        if (!cancelled) {
          setTasks(data)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load company tasks')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [fetchTasks, refreshSignal])

  async function handleComplete(task) {
    setError('')
    try {
      await api.completeTask(task.id)
      const data = await fetchTasks()
      setTasks(data)
      onWorkspaceChanged?.()
      onNotify?.(`Completed ${task.task_key}`)
    } catch (err) {
      setError(err.message || 'Could not complete task')
      onNotify?.(err.message || 'Could not complete task', 'error')
    }
  }

  async function handleStatusChange(taskId, nextStatus) {
    setError('')
    try {
      await api.updateTask(taskId, { status: nextStatus })
      const data = await fetchTasks()
      setTasks(data)
      onWorkspaceChanged?.()
      onNotify?.('Task status updated')
    } catch (err) {
      setError(err.message || 'Could not update status')
      onNotify?.(err.message || 'Could not update status', 'error')
    }
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>All Company Tasks</h1>
          <p className="muted">
            Monitor every active and completed task across all projects and team members.
          </p>
        </div>

        <div className="segmented">
          <button
            type="button"
            className={completion === '' ? 'active' : ''}
            onClick={() => setCompletion('')}
          >
            All
          </button>
          <button
            type="button"
            className={completion === 'active' ? 'active' : ''}
            onClick={() => setCompletion('active')}
          >
            Active
          </button>
          <button
            type="button"
            className={completion === 'completed' ? 'active' : ''}
            onClick={() => setCompletion('completed')}
          >
            Completed
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search tasks..."
          />
        </div>

        <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.key} · {p.name}
            </option>
          ))}
        </select>

        <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)}>
          <option value="">All Assignees</option>
          <option value="__unassigned__">Unassigned</option>
          {companyUsers.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>

        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          {TASK_STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>

        <select value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">All Priorities</option>
          {TASK_PRIORITIES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="alert-error">{error}</div>}

      <div className="panel">
        {loading && tasks.length === 0 ? (
          <div className="loading-box">Loading company tasks...</div>
        ) : tasks.length === 0 ? (
          <div className="empty-state">
            <ListChecks size={28} />
            <h3>No tasks found</h3>
            <p>Adjust your filters or create tasks inside a project.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="task-table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Project</th>
                  <th>Assignee</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Due Date</th>
                  <th>Completed Date</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => {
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
                        {task.assignee ? (
                          <div className="assignee-cell">
                            <Avatar user={task.assignee} size={22} />
                            <span>{task.assignee.name}</span>
                          </div>
                        ) : (
                          <span className="muted-sm">Unassigned</span>
                        )}
                      </td>
                      <td>
                        <select
                          className="inline-select"
                          value={task.status}
                          onChange={(e) => handleStatusChange(task.id, e.target.value)}
                        >
                          {TASK_STATUSES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <span className="priority-pill" style={{ color: pri.color }}>
                          {pri.label}
                        </span>
                      </td>
                      <td>
                        {task.due_date ? (
                          <span className={`due-chip ${overdue ? 'overdue' : ''}`}>
                            <Calendar size={12} />
                            <span>{formatShortDate(task.due_date)}</span>
                          </span>
                        ) : (
                          <span className="muted-sm">—</span>
                        )}
                      </td>
                      <td>
                        {done && task.completed_at ? (
                          <span className="completed-chip">
                            {formatTimestamp(task.completed_at)}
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
                            onClick={() => handleComplete(task)}
                          >
                            <CheckCircle2 size={13} />
                            <span>Complete</span>
                          </button>
                        ) : (
                          <span className="muted-sm">Completed</span>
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
    </div>
  )
}
