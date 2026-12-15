import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronRight,
  ExternalLink,
  FolderKanban,
  ListChecks,
  Search,
} from 'lucide-react'
import { api } from '../api'
import {
  PROJECT_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  formatShortDate,
  formatTimestamp,
  getPriorityMeta,
  getProjectStatusMeta,
  isOverdue,
} from '../constants'
import { useDebouncedValue } from '../useDebouncedValue'
import Avatar from './Avatar'

const PROJECT_PAGE_SIZE = 24
const TASK_PAGE_SIZE = 30

export default function AdminTasksView({
  currentUser,
  companyUsers = [],
  refreshSignal,
  onSelectTask,
  onSelectProject,
  onProjectChanged,
  onNotify,
}) {
  const [selectedProject, setSelectedProject] = useState(null)

  const [projects, setProjects] = useState([])
  const [projectsLoading, setProjectsLoading] = useState(true)
  const [loadingMoreProjects, setLoadingMoreProjects] = useState(false)
  const [hasMoreProjects, setHasMoreProjects] = useState(false)
  const [projQ, setProjQ] = useState('')
  const debouncedProjQ = useDebouncedValue(projQ, 250)
  const [projStatus, setProjStatus] = useState('')

  const [tasks, setTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(false)
  const [loadingMoreTasks, setLoadingMoreTasks] = useState(false)
  const [hasMoreTasks, setHasMoreTasks] = useState(false)
  const [completingTaskId, setCompletingTaskId] = useState(null)
  const [completion, setCompletion] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [q, setQ] = useState('')
  const debouncedQ = useDebouncedValue(q, 250)

  const [error, setError] = useState('')

  const fetchProjects = useCallback(
    async (offset = 0) => {
      return api.listProjects({
        q: debouncedProjQ.trim() || undefined,
        status: projStatus || undefined,
        limit: PROJECT_PAGE_SIZE,
        offset,
      })
    },
    [debouncedProjQ, projStatus]
  )

  useEffect(() => {
    if (selectedProject) return
    let cancelled = false
    fetchProjects(0)
      .then((data) => {
        if (!cancelled) {
          setProjects(data)
          setHasMoreProjects(data.length === PROJECT_PAGE_SIZE)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load projects')
      })
      .finally(() => {
        if (!cancelled) setProjectsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedProject, fetchProjects, refreshSignal])

  const selectedProjectId = selectedProject?.id

  const fetchProjectTasks = useCallback(
    async (offset = 0, limit = TASK_PAGE_SIZE) => {
      if (!selectedProjectId) return []
      const params = {
        project_id: selectedProjectId,
        completion: completion || undefined,
        status: status || undefined,
        priority: priority || undefined,
        q: debouncedQ.trim() || undefined,
        limit,
        offset,
      }
      if (assigneeFilter === '__unassigned__') {
        params.unassigned = true
      } else if (assigneeFilter) {
        params.assignee_id = assigneeFilter
      }
      return api.adminListTasks(params)
    },
    [selectedProjectId, completion, assigneeFilter, status, priority, debouncedQ]
  )

  useEffect(() => {
    if (!selectedProjectId) return
    let cancelled = false
    fetchProjectTasks(0, TASK_PAGE_SIZE)
      .then((data) => {
        if (!cancelled) {
          setTasks(data)
          setHasMoreTasks(data.length === TASK_PAGE_SIZE)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load project tasks')
      })
      .finally(() => {
        if (!cancelled) setTasksLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedProjectId, fetchProjectTasks, refreshSignal])

  function handleOpenProject(project) {
    setError('')
    setTasks([])
    setHasMoreTasks(false)
    setTasksLoading(true)
    setCompletion('')
    setAssigneeFilter('')
    setStatus('')
    setPriority('')
    setQ('')
    setSelectedProject(project)
  }

  function handleBackToProjects() {
    setSelectedProject(null)
    setTasks([])
    setError('')
    setProjectsLoading(projects.length === 0)
  }

  async function handleLoadMoreProjects() {
    setLoadingMoreProjects(true)
    try {
      const next = await fetchProjects(projects.length)
      setProjects((prev) => {
        const seen = new Set(prev.map((p) => p.id))
        return [...prev, ...next.filter((p) => !seen.has(p.id))]
      })
      setHasMoreProjects(next.length === PROJECT_PAGE_SIZE)
    } catch (err) {
      setError(err.message || 'Could not load more projects')
    } finally {
      setLoadingMoreProjects(false)
    }
  }

  async function handleLoadMoreTasks() {
    setLoadingMoreTasks(true)
    try {
      const next = await fetchProjectTasks(tasks.length, TASK_PAGE_SIZE)
      setTasks((prev) => {
        const seen = new Set(prev.map((t) => t.id))
        return [...prev, ...next.filter((t) => !seen.has(t.id))]
      })
      setHasMoreTasks(next.length === TASK_PAGE_SIZE)
    } catch (err) {
      setError(err.message || 'Could not load more tasks')
    } finally {
      setLoadingMoreTasks(false)
    }
  }

  async function handleComplete(task) {
    setCompletingTaskId(task.id)
    setError('')
    try {
      await api.completeTask(task.id)
      const limit = Math.min(100, Math.max(TASK_PAGE_SIZE, tasks.length))
      const [data, updatedProj] = await Promise.all([
        fetchProjectTasks(0, limit),
        api.getProject(selectedProject.id),
      ])
      setTasks(data)
      setHasMoreTasks(data.length === limit)
      setSelectedProject(updatedProj)
      onProjectChanged?.(selectedProject.id)
      onNotify?.(`Completed ${task.task_key}`)
    } catch (err) {
      setError(err.message || 'Could not complete task')
      onNotify?.(err.message || 'Could not complete task', 'error')
    } finally {
      setCompletingTaskId(null)
    }
  }

  async function handleStatusChange(taskId, nextStatus) {
    setError('')
    try {
      await api.updateTask(taskId, { status: nextStatus })
      const limit = Math.min(100, Math.max(TASK_PAGE_SIZE, tasks.length))
      const [data, updatedProj] = await Promise.all([
        fetchProjectTasks(0, limit),
        api.getProject(selectedProject.id),
      ])
      setTasks(data)
      setHasMoreTasks(data.length === limit)
      setSelectedProject(updatedProj)
      onProjectChanged?.(selectedProject.id)
      onNotify?.(nextStatus === 'done' ? 'Task marked as completed' : 'Task status updated')
    } catch (err) {
      setError(err.message || 'Could not update status')
      onNotify?.(err.message || 'Could not update status', 'error')
    }
  }

  if (selectedProject) {
    const projStatusMeta = getProjectStatusMeta(selectedProject.status)
    return (
      <div className="page-container">
        <div className="page-header">
          <div className="detail-header-left">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={handleBackToProjects}
            >
              <ArrowLeft size={15} />
              <span>Back to Projects</span>
            </button>
            <div>
              <div className="project-title-row">
                <span
                  className="project-key-pill"
                  style={{
                    backgroundColor: `${selectedProject.color}20`,
                    color: selectedProject.color,
                  }}
                >
                  {selectedProject.key}
                </span>
                <h1>{selectedProject.name}</h1>
                <span className="status-pill" style={{ color: projStatusMeta.color }}>
                  {projStatusMeta.label}
                </span>
              </div>
              <p className="muted">
                Active and completed tasks for {selectedProject.name}.
              </p>
            </div>
          </div>

          <div className="drawer-actions">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => onSelectProject(selectedProject.id)}
            >
              <ExternalLink size={14} />
              <span>Open Workspace</span>
            </button>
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
        </div>

        <div className="toolbar">
          <div className="search-box">
            <Search size={15} />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search title or #key..."
            />
          </div>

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
          {tasksLoading && tasks.length === 0 ? (
            <div className="loading-box">Loading project tasks...</div>
          ) : tasks.length === 0 ? (
            <div className="empty-state">
              <ListChecks size={28} />
              <h3>No tasks found</h3>
              <p>Adjust your filters or add tasks inside this project.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="task-table">
                <thead>
                  <tr>
                    <th>Task</th>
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
                    const isAssignee = task.assignee_id === currentUser?.id
                    const rowStatuses =
                      isAssignee || done
                        ? TASK_STATUSES
                        : TASK_STATUSES.filter((s) => s.id !== 'done')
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
                            {rowStatuses.map((s) => (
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
                          {!done && isAssignee ? (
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
                          ) : done ? (
                            <span className="muted-sm">Completed</span>
                          ) : (
                            <span className="muted-sm">Assignee only</span>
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

        {hasMoreTasks && (
          <div className="load-more-row">
            <button
              type="button"
              className="btn-secondary"
              disabled={loadingMoreTasks}
              onClick={handleLoadMoreTasks}
            >
              {loadingMoreTasks ? 'Loading...' : 'Load more tasks'}
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Tasks by Project</h1>
          <p className="muted">
            Select a project to inspect and manage its active and completed tasks.
          </p>
        </div>
      </div>

      <div className="toolbar">
        <div className="search-box">
          <Search size={15} />
          <input
            type="search"
            value={projQ}
            onChange={(e) => setProjQ(e.target.value)}
            placeholder="Search projects by name or key..."
          />
        </div>
        <select value={projStatus} onChange={(e) => setProjStatus(e.target.value)}>
          <option value="">All Statuses</option>
          {PROJECT_STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="alert-error">{error}</div>}

      <div className="panel">
        {projectsLoading && projects.length === 0 ? (
          <div className="loading-box">Loading projects...</div>
        ) : projects.length === 0 ? (
          <div className="empty-state">
            <FolderKanban size={28} />
            <h3>No projects found</h3>
            <p>Create a project or adjust your search filter.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="task-table">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Status</th>
                  <th>Open Tasks</th>
                  <th>Completed</th>
                  <th>Overdue</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {projects.map((proj) => {
                  const st = getProjectStatusMeta(proj.status)
                  const openCount = proj.task_count - proj.completed_task_count
                  return (
                    <tr
                      key={proj.id}
                      className="clickable-row"
                      onClick={() => handleOpenProject(proj)}
                    >
                      <td>
                        <div className="member-info">
                          <span
                            className="project-key-pill"
                            style={{
                              backgroundColor: `${proj.color}20`,
                              color: proj.color,
                            }}
                          >
                            {proj.key}
                          </span>
                          <strong>{proj.name}</strong>
                        </div>
                      </td>
                      <td>
                        <span className="status-pill" style={{ color: st.color }}>
                          {st.label}
                        </span>
                      </td>
                      <td>
                        <span className="stat-pill">Open: {openCount}</span>
                      </td>
                      <td>
                        <span className="stat-pill done">
                          Done: {proj.completed_task_count}
                        </span>
                      </td>
                      <td>
                        {proj.overdue_task_count > 0 ? (
                          <span className="stat-pill overdue">
                            Overdue: {proj.overdue_task_count}
                          </span>
                        ) : (
                          <span className="muted-sm">0</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleOpenProject(proj)
                          }}
                        >
                          <span>View Tasks</span>
                          <ChevronRight size={14} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {hasMoreProjects && (
        <div className="load-more-row">
          <button
            type="button"
            className="btn-secondary"
            disabled={loadingMoreProjects}
            onClick={handleLoadMoreProjects}
          >
            {loadingMoreProjects ? 'Loading...' : 'Load more projects'}
          </button>
        </div>
      )}
    </div>
  )
}
