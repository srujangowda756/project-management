import { useCallback, useEffect, useState } from 'react'
import { Calendar, CheckCircle2, CheckSquare, Search } from 'lucide-react'
import { api } from '../api'
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  formatShortDate,
  formatTimestamp,
  getPriorityMeta,
  isOverdue,
} from '../constants'

export default function MyTasksView({
  isAdmin = false,
  onSelectTask,
  onSelectProject,
  onChanged,
  onNotify,
  refreshSignal,
}) {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [overdueOnly, setOverdueOnly] = useState(false)

  const fetchMyTasks = useCallback(async () => {
    const data = await api.listMyTasks({
      q: q.trim() || undefined,
      status: status || undefined,
      priority: priority || undefined,
      overdue: overdueOnly ? true : undefined,
    })
    return data
  }, [q, status, priority, overdueOnly])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchMyTasks()
      setTasks(data)
    } catch (err) {
      setError(err.message || 'Could not load your tasks')
    } finally {
      setLoading(false)
    }
  }, [fetchMyTasks])

  useEffect(() => {
    let cancelled = false
    fetchMyTasks()
      .then((data) => {
        if (!cancelled) {
          setTasks(data)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load your tasks')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [fetchMyTasks, refreshSignal])

  async function handleStatusChange(taskId, newStatus) {
    try {
      await api.updateTask(taskId, { status: newStatus })
      await load()
      onChanged?.()
      onNotify?.('Task status updated')
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not update status', 'error')
    }
  }

  async function handleComplete(task) {
    setError('')
    try {
      await api.completeTask(task.id)
      await load()
      onChanged?.()
      onNotify?.(`Completed ${task.task_key}`)
    } catch (err) {
      setError(err.message || 'Could not complete task')
      onNotify?.(err.message || 'Could not complete task', 'error')
    }
  }

  const availableStatuses = isAdmin
    ? TASK_STATUSES
    : TASK_STATUSES.filter((s) => s.id !== 'done')

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>My Tasks</h1>
          <p className="muted">All tasks assigned to you across company projects.</p>
        </div>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search your tasks..."
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          {availableStatuses.map((s) => (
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
        <label className="toggle-pill">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
          />
          <span>Overdue only</span>
        </label>
      </div>

      {error && <div className="alert-error">{error}</div>}

      <div className="panel">
        {loading ? (
          <div className="loading-box">Loading tasks...</div>
        ) : tasks.length === 0 ? (
          <div className="empty-state">
            <CheckSquare size={28} />
            <h3>No matching tasks</h3>
            <p>Tasks assigned to you in any project will appear here.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="task-table">
              <thead>
                <tr>
                  <th>Task</th>
                  <th>Project</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Due Date</th>
                  {isAdmin && <th>Completed Date</th>}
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
                        <select
                          className="inline-select"
                          value={task.status}
                          onChange={(e) => handleStatusChange(task.id, e.target.value)}
                        >
                          {availableStatuses.map((s) => (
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
                      {isAdmin && (
                        <td>
                          {done && task.completed_at ? (
                            <span className="completed-chip">
                              {formatTimestamp(task.completed_at)}
                            </span>
                          ) : (
                            <span className="muted-sm">—</span>
                          )}
                        </td>
                      )}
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
