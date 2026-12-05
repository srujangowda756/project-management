import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FolderKanban,
  Plus,
  User as UserIcon,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import {
  formatShortDate,
  getPriorityMeta,
  getProjectStatusMeta,
  getStatusMeta,
  isOverdue,
} from '../constants'
import Avatar from './Avatar'

export default function OverviewView({
  dashboard,
  projects,
  onSelectProject,
  onSelectTask,
  onNewProject,
}) {
  const [scope, setScope] = useState('all')

  const filteredProjects = projects.filter((p) => {
    if (scope === 'personal') return p.is_personal
    if (scope === 'team') return !p.is_personal
    return true
  })

  const stats = dashboard || {
    active_projects: 0,
    my_open_tasks: 0,
    due_soon_tasks: 0,
    overdue_tasks: 0,
    completed_tasks: 0,
    total_tasks: 0,
    my_tasks: [],
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Workspace Overview</h1>
          <p className="muted">
            Track progress across your personal and team projects at a glance.
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={onNewProject}>
          <Plus size={16} />
          <span>New Project</span>
        </button>
      </div>

      <div className="kpi-grid">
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
            <div className="kpi-value">
              {stats.completed_tasks}/{stats.total_tasks}
            </div>
            <div className="kpi-label">Tasks Completed</div>
          </div>
        </div>
      </div>

      <div className="overview-grid">
        <section className="panel">
          <div className="panel-header">
            <h2>Projects ({filteredProjects.length})</h2>
            <div className="segmented">
              <button
                type="button"
                className={scope === 'all' ? 'active' : ''}
                onClick={() => setScope('all')}
              >
                All
              </button>
              <button
                type="button"
                className={scope === 'personal' ? 'active' : ''}
                onClick={() => setScope('personal')}
              >
                Personal
              </button>
              <button
                type="button"
                className={scope === 'team' ? 'active' : ''}
                onClick={() => setScope('team')}
              >
                Team
              </button>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="empty-state">
              <FolderKanban size={28} />
              <h3>No projects in this view</h3>
              <p>Create a project to organize tasks on a Kanban board or list.</p>
              <button type="button" className="btn-primary" onClick={onNewProject}>
                <Plus size={15} />
                <span>Create Project</span>
              </button>
            </div>
          ) : (
            <div className="project-cards">
              {filteredProjects.map((project) => {
                const pct =
                  project.task_count > 0
                    ? Math.round((project.completed_task_count / project.task_count) * 100)
                    : 0
                const st = getProjectStatusMeta(project.status)
                return (
                  <button
                    key={project.id}
                    type="button"
                    className="project-card"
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
                        {project.is_personal ? (
                          <>
                            <UserIcon size={12} />
                            <span>Personal</span>
                          </>
                        ) : (
                          <>
                            <Users size={12} />
                            <span>{project.member_count} members</span>
                          </>
                        )}
                      </div>
                      <div className="avatar-stack">
                        {project.members.slice(0, 4).map((m) => (
                          <Avatar key={m.id} user={m.user} size={22} />
                        ))}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2>My Open Tasks</h2>
            <span className="muted-sm">{stats.my_tasks.length} active</span>
          </div>

          {stats.my_tasks.length === 0 ? (
            <div className="empty-state compact">
              <CheckCircle2 size={24} />
              <p>You have no open assigned tasks right now.</p>
            </div>
          ) : (
            <div className="mini-task-list">
              {stats.my_tasks.map((task) => {
                const pri = getPriorityMeta(task.priority)
                const st = getStatusMeta(task.status)
                const overdue = isOverdue(task.due_date, task.status)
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
                        <span className={`due-chip ${overdue ? 'overdue' : ''}`}>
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
