import { useCallback, useEffect, useState } from 'react'
import {
  Kanban,
  ListTodo,
  Plus,
  Search,
  Settings,
  Users,
} from 'lucide-react'
import { api } from '../api'
import {
  TASK_PRIORITIES,
  getProjectStatusMeta,
} from '../constants'
import Avatar from './Avatar'
import KanbanBoard from './KanbanBoard'
import ProjectTeamLabels from './ProjectTeamLabels'
import TaskListView from './TaskListView'
import TaskModal from './TaskModal'

export default function ProjectWorkspace({
  project,
  companyUsers = [],
  currentUser,
  refreshSignal,
  onSelectTask,
  onEditProject,
  onDeleteProject,
  onAddUser,
  onProjectsChanged,
  onNotify,
  onConfirm,
}) {
  const [view, setView] = useState('board')
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Filters
  const [q, setQ] = useState('')
  const [priority, setPriority] = useState('')
  const [assigneeFilter, setAssigneeFilter] = useState('')
  const [labelId, setLabelId] = useState('')
  const [overdueOnly, setOverdueOnly] = useState(false)

  const [newTaskModalOpen, setNewTaskModalOpen] = useState(false)

  const isAdmin = currentUser?.role === 'admin'
  const canEdit = project.my_role !== 'viewer'
  const canManageProject = isAdmin

  const fetchProjectTasks = useCallback(async () => {
    const params = {
      q: q.trim() || undefined,
      priority: priority || undefined,
      label_id: labelId || undefined,
      overdue: overdueOnly ? true : undefined,
    }
    if (assigneeFilter === '__unassigned__') {
      params.unassigned = true
    } else if (assigneeFilter) {
      params.assignee_id = assigneeFilter
    }
    return api.listProjectTasks(project.id, params)
  }, [project.id, q, priority, assigneeFilter, labelId, overdueOnly])

  const loadTasks = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchProjectTasks()
      setTasks(data)
    } catch (err) {
      setError(err.message || 'Could not load tasks')
    } finally {
      setLoading(false)
    }
  }, [fetchProjectTasks])

  useEffect(() => {
    let cancelled = false
    fetchProjectTasks()
      .then((data) => {
        if (!cancelled) {
          setTasks(data)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load tasks')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [fetchProjectTasks, refreshSignal])

  async function handleCreateTask(payload) {
    const created = await api.createTask(project.id, payload)
    await loadTasks()
    onProjectsChanged()
    onNotify?.(`Created ${created?.task_key || 'task'}`)
  }

  async function handleQuickCreate(payload) {
    try {
      const created = await api.createTask(project.id, payload)
      await loadTasks()
      onProjectsChanged()
      onNotify?.(`Created ${created?.task_key || 'task'}`)
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not create task', 'error')
    }
  }

  async function handleMoveTask(taskId, targetStatus, position) {
    // Optimistic move
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: targetStatus, position } : t))
    )
    try {
      await api.moveTask(taskId, { status: targetStatus, position })
      await loadTasks()
      onProjectsChanged()
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not move task', 'error')
      await loadTasks()
    }
  }

  async function handlePatchTask(taskId, payload) {
    try {
      await api.updateTask(taskId, payload)
      await loadTasks()
      onProjectsChanged()
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Update failed', 'error')
    }
  }

  async function handleCompleteTask(taskId) {
    const target = tasks.find((t) => t.id === taskId)
    try {
      await api.completeTask(taskId)
      await loadTasks()
      onProjectsChanged()
      onNotify?.(`Completed ${target ? target.task_key : 'task'}`)
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not complete task', 'error')
    }
  }

  const statusMeta = getProjectStatusMeta(project.status)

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
          <div className="avatar-stack">
            {project.members.slice(0, 5).map((m) => (
              <Avatar key={m.id} user={m.user} size={28} />
            ))}
          </div>
          {canManageProject && (
            <button
              type="button"
              className="btn-secondary"
              onClick={onEditProject}
              title="Edit project"
            >
              <Settings size={15} />
              <span>Edit</span>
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

      <div className="workspace-controls">
        <div className="view-tabs">
          <button
            type="button"
            className={view === 'board' ? 'active' : ''}
            onClick={() => setView('board')}
          >
            <Kanban size={15} />
            <span>Board</span>
          </button>
          <button
            type="button"
            className={view === 'list' ? 'active' : ''}
            onClick={() => setView('list')}
          >
            <ListTodo size={15} />
            <span>List</span>
          </button>
          <button
            type="button"
            className={view === 'team' ? 'active' : ''}
            onClick={() => setView('team')}
          >
            <Users size={15} />
            <span>Team &amp; Labels</span>
          </button>
        </div>

        {view !== 'team' && (
          <div className="filter-strip">
            <div className="search-box">
              <Search size={14} />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Filter tasks..."
              />
            </div>

            <select value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="">All Priorities</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              value={assigneeFilter}
              onChange={(e) => setAssigneeFilter(e.target.value)}
            >
              <option value="">All Assignees</option>
              <option value={currentUser.id}>Assigned to me</option>
              <option value="__unassigned__">Unassigned</option>
              {(companyUsers.length > 0
                ? companyUsers
                : project.members.map((m) => m.user)
              )
                .filter((u) => u.id !== currentUser.id)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>

            {project.labels.length > 0 && (
              <select value={labelId} onChange={(e) => setLabelId(e.target.value)}>
                <option value="">All Labels</option>
                {project.labels.map((lbl) => (
                  <option key={lbl.id} value={lbl.id}>
                    {lbl.name}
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
          </div>
        )}
      </div>

      {error && <div className="alert-error">{error}</div>}

      {view === 'team' ? (
        <ProjectTeamLabels
          project={project}
          currentUser={currentUser}
          onReloadProject={onProjectsChanged}
          onEditProject={onEditProject}
          onDeleteProject={onDeleteProject}
          onAddUser={onAddUser}
          onNotify={onNotify}
          onConfirm={onConfirm}
        />
      ) : loading && tasks.length === 0 ? (
        <div className="loading-box">Loading project tasks...</div>
      ) : view === 'board' ? (
        <KanbanBoard
          tasks={tasks}
          canEdit={canEdit}
          canCreateTask={isAdmin}
          isAdmin={isAdmin}
          onSelectTask={onSelectTask}
          onMoveTask={handleMoveTask}
          onQuickCreate={handleQuickCreate}
          onCompleteTask={handleCompleteTask}
        />
      ) : (
        <TaskListView
          tasks={tasks}
          users={
            companyUsers.length > 0
              ? companyUsers
              : project.members.map((m) => m.user)
          }
          canEdit={canEdit}
          canAssign={isAdmin}
          isAdmin={isAdmin}
          onSelectTask={onSelectTask}
          onPatchTask={handlePatchTask}
          onCompleteTask={handleCompleteTask}
        />
      )}

      {isAdmin && newTaskModalOpen && (
        <TaskModal
          project={project}
          users={
            companyUsers.length > 0
              ? companyUsers
              : project.members.map((m) => m.user)
          }
          onClose={() => setNewTaskModalOpen(false)}
          onCreate={handleCreateTask}
        />
      )}
    </div>
  )
}
