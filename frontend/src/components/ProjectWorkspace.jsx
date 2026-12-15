import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import {
  Check,
  Copy,
  ExternalLink,
  LayoutDashboard,
  Link2,
  ListTodo,
  Pencil,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react'
import { api } from '../api'
import { TASK_PRIORITIES, TASK_STATUSES, getProjectStatusMeta } from '../constants'
import { formatLinkHost, getLinkTypeIcon } from '../linkIcons'
import { useDebouncedValue } from '../useDebouncedValue'
import LinksEditor from './LinksEditor'

const ProjectOverviewTab = lazy(() => import('./ProjectOverviewTab'))
const TaskListView = lazy(() => import('./TaskListView'))
const TaskModal = lazy(() => import('./TaskModal'))

const PAGE_SIZE = 25

export default function ProjectWorkspace({
  project,
  companyUsers = [],
  currentUser,
  refreshSignal,
  onSelectTask,
  onEditProject,
  onRefreshProject,
  onNotify,
}) {
  const [view, setView] = useState('overview')
  const [overview, setOverview] = useState(null)
  const [overviewLoading, setOverviewLoading] = useState(true)

  const [tasks, setTasks] = useState([])
  const [tasksLoading, setTasksLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMoreTasks, setHasMoreTasks] = useState(false)
  const [completingTaskId, setCompletingTaskId] = useState(null)
  const [error, setError] = useState('')

  // Filters for Tasks list tab
  const [q, setQ] = useState('')
  const debouncedQ = useDebouncedValue(q, 250)
  const [statusFilter, setStatusFilter] = useState('')
  const [priority, setPriority] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [overdueOnly, setOverdueOnly] = useState(false)

  const [newTaskModalOpen, setNewTaskModalOpen] = useState(false)
  const [editingLinks, setEditingLinks] = useState(false)
  const [draftLinks, setDraftLinks] = useState({})
  const [savingLinks, setSavingLinks] = useState(false)
  const [copiedLinkKey, setCopiedLinkKey] = useState(null)

  const isAdmin = currentUser?.role === 'admin'
  const canEdit = true
  const canManageProject = isAdmin

  useEffect(() => {
    if (!copiedLinkKey) return
    const timer = setTimeout(() => setCopiedLinkKey(null), 2000)
    return () => clearTimeout(timer)
  }, [copiedLinkKey])

  async function handleCopyLink(linkName, linkUrl) {
    try {
      await navigator.clipboard.writeText(linkUrl)
      setCopiedLinkKey(linkName)
      onNotify?.(`Copied ${linkName} link`, 'info')
    } catch {
      onNotify?.('Could not copy link to clipboard', 'error')
    }
  }

  const buildTaskParams = useCallback(
    (offset = 0, limit = PAGE_SIZE) => {
      const params = {
        q: debouncedQ.trim() || undefined,
        status: statusFilter || undefined,
        priority: priority || undefined,
        overdue: overdueOnly ? true : undefined,
        limit,
        offset,
      }
      if (assigneeFilter === '__unassigned__') {
        params.unassigned = true
      } else if (assigneeFilter) {
        params.assignee_id = assigneeFilter
      }
      return params
    },
    [debouncedQ, statusFilter, priority, assigneeFilter, overdueOnly]
  )

  const loadOverview = useCallback(async () => {
    try {
      const data = await api.getProjectOverview(project.id)
      setOverview(data)
      setError('')
    } catch (err) {
      setError(err.message || 'Could not load project overview')
    } finally {
      setOverviewLoading(false)
    }
  }, [project.id])

  const loadTasks = useCallback(
    async (limitOverride) => {
      const limit = Math.min(100, Math.max(PAGE_SIZE, limitOverride || PAGE_SIZE))
      setTasksLoading(true)
      try {
        const data = await api.listProjectTasks(project.id, buildTaskParams(0, limit))
        setTasks(data)
        setHasMoreTasks(data.length === limit)
        setError('')
      } catch (err) {
        setError(err.message || 'Could not load tasks')
      } finally {
        setTasksLoading(false)
      }
    },
    [project.id, buildTaskParams]
  )

  useEffect(() => {
    if (view !== 'overview') return
    let cancelled = false
    api
      .getProjectOverview(project.id)
      .then((data) => {
        if (!cancelled) {
          setOverview(data)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load project overview')
      })
      .finally(() => {
        if (!cancelled) setOverviewLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [project.id, view, refreshSignal])

  useEffect(() => {
    if (view !== 'list') return
    let cancelled = false
    api
      .listProjectTasks(project.id, buildTaskParams(0, PAGE_SIZE))
      .then((data) => {
        if (!cancelled) {
          setTasks(data)
          setHasMoreTasks(data.length === PAGE_SIZE)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load tasks')
      })
      .finally(() => {
        if (!cancelled) setTasksLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [project.id, view, buildTaskParams, refreshSignal])

  async function handleLoadMoreTasks() {
    setLoadingMore(true)
    try {
      const next = await api.listProjectTasks(
        project.id,
        buildTaskParams(tasks.length, PAGE_SIZE)
      )
      setTasks((prev) => {
        const seen = new Set(prev.map((t) => t.id))
        return [...prev, ...next.filter((t) => !seen.has(t.id))]
      })
      setHasMoreTasks(next.length === PAGE_SIZE)
    } catch (err) {
      setError(err.message || 'Could not load more tasks')
    } finally {
      setLoadingMore(false)
    }
  }

  async function refreshActiveTab() {
    if (view === 'overview') {
      await Promise.all([loadOverview(), onRefreshProject(project.id)])
    } else {
      await Promise.all([loadTasks(tasks.length), onRefreshProject(project.id)])
    }
  }

  async function handleCreateTask(payload) {
    const created = await api.createTask(project.id, payload)
    await refreshActiveTab()
    onNotify?.(`Created ${created?.task_key || 'task'}`)
  }

  async function handlePatchTask(taskId, payload) {
    setError('')
    try {
      await api.updateTask(taskId, payload)
      await refreshActiveTab()
      onNotify?.(
        payload.status === 'done' ? 'Task marked as completed' : 'Task updated'
      )
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Update failed', 'error')
    }
  }

  async function handleCompleteTask(taskId) {
    const target = tasks.find((t) => t.id === taskId)
    setCompletingTaskId(taskId)
    setError('')
    try {
      await api.completeTask(taskId)
      await refreshActiveTab()
      onNotify?.(`Completed ${target ? target.task_key : 'task'}`)
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not complete task', 'error')
    } finally {
      setCompletingTaskId(null)
    }
  }

  function handleOpenLinksEditor() {
    setDraftLinks(project.links || {})
    setEditingLinks(true)
  }

  async function handleSaveLinks() {
    setSavingLinks(true)
    setError('')
    try {
      await api.updateProject(project.id, { links: draftLinks })
      setEditingLinks(false)
      await onRefreshProject(project.id)
      onNotify?.('Project links updated')
    } catch (err) {
      setError(err.message || 'Could not update project links')
      onNotify?.(err.message || 'Could not update links', 'error')
    } finally {
      setSavingLinks(false)
    }
  }

  function clearFilters() {
    setQ('')
    setStatusFilter('')
    setPriority('')
    setAssigneeFilter('')
    setOverdueOnly(false)
  }

  const hasActiveFilters = Boolean(
    q.trim() || statusFilter || priority || assigneeFilter || overdueOnly
  )

  const statusMeta = getProjectStatusMeta(project.status)
  const projectLinks = Object.entries(project.links || {})
  const assignableUsers = companyUsers
  const filterStatuses = isAdmin
    ? TASK_STATUSES
    : TASK_STATUSES.filter((s) => s.id !== 'done')

  return (
    <div className="workspace-container">
      <header className="project-header">
        <div className="project-header-left">
          <span
            className="project-key-pill lg"
            style={{
              backgroundColor: `${project.color}20`,
              color: project.color,
            }}
          >
            {project.key}
          </span>
          <div>
            <div className="project-title-row">
              <h1>{project.name}</h1>
              <span className="status-pill" style={{ color: statusMeta.color }}>
                {statusMeta.label}
              </span>
            </div>
            {project.description && (
              <p className="muted-sm project-subtitle">{project.description}</p>
            )}
          </div>
        </div>

        <div className="project-header-right">
          {canManageProject && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onEditProject}
              title="Edit project"
            >
              <Settings size={15} />
              <span>Edit Project</span>
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setNewTaskModalOpen(true)}
            >
              <Plus size={16} />
              <span>New Task</span>
            </button>
          )}
        </div>
      </header>

      {(projectLinks.length > 0 || canManageProject) && (
        <section className="panel project-links-panel">
          <div className="panel-header">
            <div className="panel-title-icon">
              <Link2 size={16} />
              <h2>Project Links</h2>
            </div>
            {canManageProject && !editingLinks && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={handleOpenLinksEditor}
              >
                <Pencil size={13} />
                <span>{projectLinks.length > 0 ? 'Edit Links' : 'Add Links'}</span>
              </button>
            )}
          </div>

          {editingLinks ? (
            <div className="links-inline-body">
              <LinksEditor links={draftLinks} onChange={setDraftLinks} />
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => setEditingLinks(false)}
                  disabled={savingLinks}
                >
                  <X size={14} />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={handleSaveLinks}
                  disabled={savingLinks}
                >
                  <Check size={14} />
                  <span>{savingLinks ? 'Saving...' : 'Save Links'}</span>
                </button>
              </div>
            </div>
          ) : projectLinks.length > 0 ? (
            <div className="project-links-grid">
              {projectLinks.map(([linkName, linkUrl]) => {
                const Icon = getLinkTypeIcon(linkName)
                const copied = copiedLinkKey === linkName
                return (
                  <div key={linkName} className="project-link-card">
                    <a
                      href={linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="project-link-open"
                      title={`Open ${linkUrl}`}
                    >
                      <span className="project-link-icon">
                        <Icon size={18} />
                      </span>
                      <span className="project-link-meta">
                        <span className="project-link-name">{linkName}</span>
                        <span className="project-link-host">{formatLinkHost(linkUrl)}</span>
                      </span>
                      <ExternalLink size={14} className="project-link-ext" />
                    </a>
                    <button
                      type="button"
                      className={`project-link-copy ${copied ? 'copied' : ''}`}
                      onClick={() => handleCopyLink(linkName, linkUrl)}
                      title={`Copy ${linkName} URL`}
                    >
                      {copied ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="muted-sm no-margin">
              No links attached yet. Add frontend, backend, repo, or docs URLs for the team.
            </p>
          )}
        </section>
      )}

      <div className="workspace-controls">
        <div className="view-tabs">
          <button
            type="button"
            className={view === 'overview' ? 'active' : ''}
            onClick={() => setView('overview')}
          >
            <LayoutDashboard size={15} />
            <span>Overview</span>
          </button>
          <button
            type="button"
            className={view === 'list' ? 'active' : ''}
            onClick={() => {
              setTasksLoading(tasks.length === 0)
              setView('list')
            }}
          >
            <ListTodo size={15} />
            <span>Tasks</span>
          </button>
        </div>

        {view === 'list' && (
          <div className="filter-strip">
            <div className="search-box">
              <Search size={14} />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search title or #key..."
              />
            </div>

            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              {filterStatuses.map((s) => (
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

            {isAdmin && (
              <select
                value={assigneeFilter}
                onChange={(e) => setAssigneeFilter(e.target.value)}
              >
                <option value="">All Assignees</option>
                <option value={currentUser.id}>Assigned to me</option>
                <option value="__unassigned__">Unassigned</option>
                {assignableUsers
                  .filter((u) => u.id !== currentUser.id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            )}

            <label className="toggle-pill">
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={(e) => setOverdueOnly(e.target.checked)}
              />
              <span>Overdue</span>
            </label>

            {hasActiveFilters && (
              <button type="button" className="btn-link" onClick={clearFilters}>
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      {error && <div className="alert-error">{error}</div>}

      <Suspense fallback={<div className="loading-box">Loading...</div>}>
        {view === 'overview' ? (
          <ProjectOverviewTab
            overview={overview}
            loading={overviewLoading}
            isAdmin={isAdmin}
            canEdit={canEdit}
            currentUser={currentUser}
            completingTaskId={completingTaskId}
            onSelectTask={onSelectTask}
            onCompleteTask={handleCompleteTask}
            onOpenTasksTab={() => {
              setTasksLoading(tasks.length === 0)
              setView('list')
            }}
          />
        ) : tasksLoading && tasks.length === 0 ? (
          <div className="loading-box">Loading project tasks...</div>
        ) : (
          <>
            <TaskListView
              tasks={tasks}
              users={assignableUsers}
              currentUser={currentUser}
              canEdit={canEdit}
              canAssign={isAdmin}
              isAdmin={isAdmin}
              completingTaskId={completingTaskId}
              onSelectTask={onSelectTask}
              onPatchTask={handlePatchTask}
              onCompleteTask={handleCompleteTask}
            />
            {hasMoreTasks && (
              <div className="load-more-row">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={loadingMore}
                  onClick={handleLoadMoreTasks}
                >
                  {loadingMore ? 'Loading...' : 'Load more tasks'}
                </button>
              </div>
            )}
          </>
        )}

        {isAdmin && newTaskModalOpen && (
          <TaskModal
            project={project}
            users={assignableUsers}
            onClose={() => setNewTaskModalOpen(false)}
            onCreate={handleCreateTask}
          />
        )}
      </Suspense>
    </div>
  )
}
