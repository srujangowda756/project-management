import { useCallback, useEffect, useState } from 'react'
import { Calendar, CheckSquare, Search } from 'lucide-react'
import { api } from '../api'
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  formatShortDate,
  getPriorityMeta,
  isOverdue,
} from '../constants'

export default function MyTasksView({ onSelectTask, onSelectProject, refreshSignal }) {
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
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>My Tasks</h1>
          <p className="muted">All tasks assigned to you across personal and team projects.</p>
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
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => {
                  const pri = getPriorityMeta(task.priority)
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
