import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  FolderKanban,
  Link2,
  ListTodo,
  Plus,
  Search,
} from 'lucide-react'
import { api } from '../api'
import {
  PROJECT_STATUSES,
  formatShortDate,
  getPriorityMeta,
  getProjectStatusMeta,
  getStatusMeta,
  handleTiltLeave,
  handleTiltMove,
  isDueSoon,
  isOverdue,
} from '../constants'
import { useDebouncedValue } from '../useDebouncedValue'

const PROJECTS_PAGE_SIZE = 24

export default function OverviewView({
  dashboard,
  projects,
  totalProjects,
  hasMoreProjects = false,
  loadingMoreProjects = false,
  onLoadMoreProjects,
  isAdmin = false,
  onSelectProject,
  onSelectTask,
  onNewProject,
}) {
  const [projectSearch, setProjectSearch] = useState('')
  const [projectStatus, setProjectStatus] = useState('')
  const debouncedProjectSearch = useDebouncedValue(projectSearch, 250)

  const isFiltered = Boolean(debouncedProjectSearch.trim() || projectStatus)
  const [filteredProjects, setFilteredProjects] = useState([])
  const [filtering, setFiltering] = useState(false)
  const [filteredHasMore, setFilteredHasMore] = useState(false)
  const [loadingMoreFiltered, setLoadingMoreFiltered] = useState(false)

  useEffect(() => {
    if (!isFiltered) return
    let cancelled = false
    api
      .listProjects({
        q: debouncedProjectSearch.trim() || undefined,
        status: projectStatus || undefined,
        limit: PROJECTS_PAGE_SIZE,
        offset: 0,
      })
      .then((list) => {
        if (!cancelled) {
          setFilteredProjects(list)
          setFilteredHasMore(list.length === PROJECTS_PAGE_SIZE)
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setFiltering(false)
      })
    return () => {
      cancelled = true
    }
  }, [isFiltered, debouncedProjectSearch, projectStatus])

  async function handleLoadMoreFiltered() {
    setLoadingMoreFiltered(true)
    try {
      const next = await api.listProjects({
        q: debouncedProjectSearch.trim() || undefined,
        status: projectStatus || undefined,
        limit: PROJECTS_PAGE_SIZE,
        offset: filteredProjects.length,
      })
      setFilteredProjects((prev) => {
        const seen = new Set(prev.map((p) => p.id))
        return [...prev, ...next.filter((p) => !seen.has(p.id))]
      })
      setFilteredHasMore(next.length === PROJECTS_PAGE_SIZE)
    } finally {
      setLoadingMoreFiltered(false)
    }
  }

  const displayedProjects = isFiltered ? filteredProjects : projects
  const showLoadMore = isFiltered ? filteredHasMore : hasMoreProjects
  const isLoadingMore = isFiltered ? loadingMoreFiltered : loadingMoreProjects
  const handleLoadMore = isFiltered ? handleLoadMoreFiltered : onLoadMoreProjects
  const projectCount = totalProjects ?? projects.length

  const stats = dashboard || {
    active_projects: 0,
    my_open_tasks: 0,
    due_soon_tasks: 0,
    overdue_tasks: 0,
    completed_tasks: 0,
    total_tasks: 0,
    my_tasks: [],
  }
  const overallCompletionPct =
    stats.total_tasks > 0
      ? Math.round((stats.completed_tasks / stats.total_tasks) * 100)
      : 0

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Company Overview</h1>
          <p className="muted">
            {isAdmin
              ? 'Track progress across all company projects at a glance.'
              : 'View all company projects and track tasks assigned to you.'}
          </p>
        </div>
        {isAdmin && (
          <button type="button" className="btn-primary" onClick={onNewProject}>
            <Plus size={16} />
            <span>New Project</span>
          </button>
        )}
      </div>

      <div className="kpi-grid kpi-grid-5">
        <div className="kpi-card">
          <div className="kpi-icon kpi-indigo">
            <FolderKanban size={18} />
          </div>
          <div>
            <div className="kpi-value">{stats.active_projects}</div>
            <div className="kpi-label">Active Projects</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-amber">
            <CalendarClock size={18} />
          </div>
          <div>
            <div className="kpi-value">{stats.my_open_tasks}</div>
            <div className="kpi-label">Assigned to Me</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-sky">
            <Clock size={18} />
          </div>
          <div>
            <div className="kpi-value">{stats.due_soon_tasks}</div>
            <div className="kpi-label">Due Soon (7d)</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-red">
            <AlertTriangle size={18} />
          </div>
          <div>
            <div className="kpi-value">{stats.overdue_tasks}</div>
            <div className="kpi-label">Overdue Tasks</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-green">
            <CheckCircle2 size={18} />
          </div>
          <div>
            {isAdmin ? (
              <>
                <div className="kpi-value">
                  {stats.completed_tasks}/{stats.total_tasks}
                </div>
                <div className="kpi-label">Completed ({overallCompletionPct}%)</div>
              </>
            ) : (
              <>
                <div className="kpi-value">{projectCount}</div>
                <div className="kpi-label">Total Projects</div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="overview-grid">
        <section className="panel">
          <div className="panel-header panel-header-wrap">
            <h2>All Projects ({projectCount})</h2>
            <div className="panel-filters">
              <div className="search-box compact">
                <Search size={14} />
                <input
                  type="search"
                  value={projectSearch}
                  onChange={(e) => {
                    const nextVal = e.target.value
                    setProjectSearch(nextVal)
                    if (nextVal.trim() || projectStatus) {
                      setFiltering(true)
                    }
                  }}
                  placeholder="Search projects..."
                />
              </div>
              <select
                value={projectStatus}
                onChange={(e) => {
                  const nextStatus = e.target.value
                  setProjectStatus(nextStatus)
                  if (nextStatus || projectSearch.trim()) {
                    setFiltering(true)
                  }
                }}
              >
                <option value="">All Statuses</option>
                {PROJECT_STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filtering && isFiltered ? (
            <div className="loading-box">Searching projects...</div>
          ) : displayedProjects.length === 0 ? (
            <div className="empty-state">
              <FolderKanban size={28} />
              <h3>{isFiltered ? 'No matching projects' : 'No projects yet'}</h3>
              <p>
                {isFiltered
                  ? 'Try adjusting your search or status filter.'
                  : isAdmin
                    ? 'Create a project to organize tasks and track milestones.'
                    : 'Projects created by an admin will appear here.'}
              </p>
              {isAdmin && !isFiltered && (
                <button type="button" className="btn-primary" onClick={onNewProject}>
                  <Plus size={15} />
                  <span>Create Project</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="project-cards">
                {displayedProjects.map((project) => {
                  const pct =
                    project.task_count > 0
                      ? Math.round((project.completed_task_count / project.task_count) * 100)
                      : 0
                  const st = getProjectStatusMeta(project.status)
                  const linkCount = Object.keys(project.links || {}).length
                  return (
                    <button
                      key={project.id}
                      type="button"
                      className="project-card project-card-3d"
                      onMouseMove={(e) => handleTiltMove(e, 4)}
                      onMouseLeave={handleTiltLeave}
                      onClick={() => onSelectProject(project.id)}
                    >
                      <div className="project-card-top">
                        <span
                          className="project-key-pill"
                          style={{
                            backgroundColor: `${project.color}20`,
                            color: project.color,
                          }}
                        >
                          {project.key}
                        </span>
                        <span className="status-pill" style={{ color: st.color }}>
                          {st.label}
                        </span>
                      </div>

                      <div className="project-card-title">{project.name}</div>
                      {project.description && (
                        <div className="project-card-desc">{project.description}</div>
                      )}

                      <div className="progress-block">
                        <div className="progress-labels">
                          <span>
                            {project.completed_task_count}/{project.task_count} done
                          </span>
                          <span>{pct}%</span>
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{ width: `${pct}%`, backgroundColor: project.color }}
                          />
                        </div>
                      </div>

                      <div className="project-card-footer">
                        <div className="scope-tag">
                          <ListTodo size={12} />
                          <span>
                            {project.task_count - project.completed_task_count} open
                          </span>
                        </div>
                        {linkCount > 0 && (
                          <div className="scope-tag">
                            <Link2 size={12} />
                            <span>{linkCount} links</span>
                          </div>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>

              {showLoadMore && handleLoadMore && (
                <div className="load-more-row">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={isLoadingMore}
                    onClick={handleLoadMore}
                  >
                    {isLoadingMore ? 'Loading...' : 'Load more projects'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2>My Open Tasks</h2>
            <div className="panel-header-pills">
              {stats.due_soon_tasks > 0 && (
                <span className="due-chip due-soon">{stats.due_soon_tasks} due soon</span>
              )}
              <span className="muted-sm">{stats.my_tasks.length} active</span>
            </div>
          </div>

          {stats.my_tasks.length === 0 ? (
            <div className="empty-state compact">
              <CheckCircle2 size={24} />
              <p>All caught up! You have no open assigned tasks right now.</p>
            </div>
          ) : (
            <div className="mini-task-list">
              {stats.my_tasks.map((task) => {
                const pri = getPriorityMeta(task.priority)
                const st = getStatusMeta(task.status)
                const overdue = isOverdue(task.due_date, task.status)
                const soon = isDueSoon(task.due_date, task.status)
                return (
                  <button
                    key={task.id}
                    type="button"
                    className="mini-task-row"
                    onClick={() => onSelectTask(task.id)}
                  >
                    <div className="mini-task-main">
                      <div className="mini-task-meta">
                        <span
                          className="mini-project-dot"
                          style={{ backgroundColor: task.project_color }}
                        />
                        <span className="task-key">{task.task_key}</span>
                        <span className="priority-badge" style={{ color: pri.color }}>
                          {pri.label}
                        </span>
                      </div>
                      <div className="mini-task-title">{task.title}</div>
                    </div>
                    <div className="mini-task-right">
                      <span className="status-chip" style={{ color: st.color }}>
                        {st.label}
                      </span>
                      {task.due_date && (
                        <span
                          className={`due-chip ${
                            overdue ? 'overdue' : soon ? 'due-soon' : ''
                          }`}
                        >
                          {formatShortDate(task.due_date)}
                        </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
