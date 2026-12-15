import { useCallback, useEffect, useMemo, useState } from 'react'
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
import { useDebouncedValue } from '../useDebouncedValue'

const PAGE_SIZE = 25

export default function MyTasksView({
  isAdmin = false,
  onSelectTask,
  onSelectProject,
  onProjectChanged,
  onNotify,
  refreshSignal,
}) {
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [completingTaskId, setCompletingTaskId] = useState(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [overdueOnly, setOverdueOnly] = useState(false)
  const debouncedQ = useDebouncedValue(q, 250)

  const fetchMyTasks = useCallback(
    async (offset = 0, limit = PAGE_SIZE) => {
      return api.listMyTasks({
        q: debouncedQ.trim() || undefined,
        status: status || undefined,
        priority: priority || undefined,
        overdue: overdueOnly ? true : undefined,
        limit,
        offset,
      })
    },
    [debouncedQ, status, priority, overdueOnly]
  )

  const load = useCallback(
    async (limitOverride) => {
      const limit = Math.min(100, Math.max(PAGE_SIZE, limitOverride || PAGE_SIZE))
      setLoading(true)
      setError('')
      try {
        const data = await fetchMyTasks(0, limit)
        setTasks(data)
        setHasMore(data.length === limit)
      } catch (err) {
        setError(err.message || 'Could not load your tasks')
      } finally {
        setLoading(false)
      }
    },
    [fetchMyTasks]
  )

  useEffect(() => {
    let cancelled = false
    fetchMyTasks(0, PAGE_SIZE)
      .then((data) => {
        if (!cancelled) {
          setTasks(data)
          setHasMore(data.length === PAGE_SIZE)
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

  async function handleStatusChange(task, newStatus) {
    try {
      await api.updateTask(task.id, { status: newStatus })
      await Promise.all([load(tasks.length), onProjectChanged?.(task.project_id)])
      onNotify?.(newStatus === 'done' ? `Completed ${task.task_key}` : 'Task status updated')
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not update status', 'error')
    }
  }

  async function handleComplete(task) {
    setCompletingTaskId(task.id)
    setError('')
    try {
      await api.completeTask(task.id)
      await Promise.all([load(tasks.length), onProjectChanged?.(task.project_id)])
      onNotify?.(`Completed ${task.task_key}`)
    } catch (err) {
      setError(err.message || 'Could not complete task')
      onNotify?.(err.message || 'Could not complete task', 'error')
    } finally {
      setCompletingTaskId(null)
    }
  }

  async function handleLoadMore() {
    setLoadingMore(true)
    try {
      const next = await fetchMyTasks(tasks.length, PAGE_SIZE)
      setTasks((prev) => {
        const seen = new Set(prev.map((t) => t.id))
        return [...prev, ...next.filter((t) => !seen.has(t.id))]
      })
      setHasMore(next.length === PAGE_SIZE)
    } catch (err) {
      setError(err.message || 'Could not load more tasks')
    } finally {
      setLoadingMore(false)
    }
  }

  const availableStatuses = TASK_STATUSES

  const projectGroups = useMemo(() => {
    const map = new Map()
    for (const task of tasks) {
      let group = map.get(task.project_id)
      if (!group) {
        group = {
          projectId: task.project_id,
          projectName: task.project_name,
          projectKey: task.project_key,
          projectColor: task.project_color,
          tasks: [],
        }
        map.set(task.project_id, group)
      }
      group.tasks.push(task)
    }
    return Array.from(map.values())
  }, [tasks])

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>My Tasks</h1>
          <p className="muted">All tasks assigned to you, organized per project.</p>
        </div>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title, key (WR-12), or project..."
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All Statuses</option>
          {(isAdmin ? TASK_STATUSES : TASK_STATUSES.filter((s) => s.id !== 'done')).map((s) => (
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

      {loading && tasks.length === 0 ? (
        <div className="panel">
          <div className="loading-box">Loading tasks...</div>
        </div>
      ) : tasks.length === 0 ? (
        <div className="panel">
          <div className="empty-state">
            <CheckSquare size={28} />
            <h3>No matching tasks</h3>
            <p>Tasks assigned to you in any project will appear here.</p>
          </div>
        </div>
      ) : (
        <div className="grouped-projects-stack">
          {projectGroups.map((group) => (
            <section key={group.projectId} className="panel">
              <div className="panel-header">
                <button
                  type="button"
                  className="project-group-btn"
                  onClick={() => onSelectProject(group.projectId)}
                >
                  <span
                    className="project-key-pill"
                    style={{
                      backgroundColor: `${group.projectColor}20`,
                      color: group.projectColor,
                    }}
                  >
                    {group.projectKey}
                  </span>
                  <h2>{group.projectName}</h2>
                </button>
                <span className="muted-sm">
                  {group.tasks.length} task{group.tasks.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="table-wrap">
                <table className="task-table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Status</th>
                      <th>Priority</th>
                      <th>Due Date</th>
                      {isAdmin && <th>Completed Date</th>}
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.tasks.map((task) => {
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
                            <select
                              className="inline-select"
                              value={task.status}
                              onChange={(e) => handleStatusChange(task, e.target.value)}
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
                                disabled={completingTaskId === task.id}
                                onClick={() => handleComplete(task)}
                              >
                                <CheckCircle2 size={13} />
                                <span>
                                  {completingTaskId === task.id ? 'Completing...' : 'Complete'}
                                </span>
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
            </section>
          ))}
        </div>
      )}

      {hasMore && (
        <div className="load-more-row">
          <button
            type="button"
            className="btn-secondary"
            disabled={loadingMore}
            onClick={handleLoadMore}
          >
            {loadingMore ? 'Loading...' : 'Load more tasks'}
          </button>
        </div>
      )}
    </div>
  )
}
