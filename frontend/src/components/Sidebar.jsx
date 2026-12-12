import {
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Moon,
  Plus,
  Sun,
  User as UserIcon,
  UserPlus,
  Users,
} from 'lucide-react'
import Avatar from './Avatar'

export default function Sidebar({
  user,
  projects,
  activeRoute,
  onNavigate,
  onNewProject,
  onAddUser,
  onOpenProfile,
  onLogout,
  theme,
  onToggleTheme,
}) {
  const personalProjects = projects.filter((p) => p.is_personal)
  const teamProjects = projects.filter((p) => !p.is_personal)

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <div className="brand-icon">
            <FolderKanban size={18} />
          </div>
          <div>
            <div className="brand-title">ProjectFlow</div>
            <div className="brand-sub">Workspace</div>
          </div>
        </div>
        <button
          type="button"
          className="btn-icon"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      <div className="sidebar-cta">
        <button type="button" className="btn-primary btn-full" onClick={onNewProject}>
          <Plus size={16} />
          <span>New Project</span>
        </button>
      </div>

      <nav className="sidebar-nav">
        <button
          type="button"
          className={`nav-item ${activeRoute.type === 'overview' ? 'active' : ''}`}
          onClick={() => onNavigate({ type: 'overview' })}
        >
          <LayoutDashboard size={16} />
          <span>Overview</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeRoute.type === 'my-tasks' ? 'active' : ''}`}
          onClick={() => onNavigate({ type: 'my-tasks' })}
        >
          <CheckSquare size={16} />
          <span>My Tasks</span>
        </button>
        <button type="button" className="nav-item" onClick={onAddUser}>
          <UserPlus size={16} />
          <span>Add User</span>
        </button>
      </nav>

      <div className="sidebar-sections">
        <div className="sidebar-section">
          <div className="section-label">
            <UserIcon size={12} />
            <span>Personal Projects ({personalProjects.length})</span>
          </div>
          {personalProjects.length === 0 ? (
            <div className="sidebar-empty">No personal projects yet</div>
          ) : (
            personalProjects.map((project) => (
              <button
                key={project.id}
                type="button"
                className={`project-nav-item ${
                  activeRoute.type === 'project' && activeRoute.projectId === project.id
                    ? 'active'
                    : ''
                }`}
                onClick={() => onNavigate({ type: 'project', projectId: project.id })}
              >
                <span className="project-dot" style={{ backgroundColor: project.color }} />
                <span className="project-nav-name">{project.name}</span>
                <span className="project-nav-count">
                  {project.task_count - project.completed_task_count}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="sidebar-section">
          <div className="section-label">
            <Users size={12} />
            <span>Team Projects ({teamProjects.length})</span>
          </div>
          {teamProjects.length === 0 ? (
            <div className="sidebar-empty">Invite members to share a project</div>
          ) : (
            teamProjects.map((project) => (
              <button
                key={project.id}
                type="button"
                className={`project-nav-item ${
                  activeRoute.type === 'project' && activeRoute.projectId === project.id
                    ? 'active'
                    : ''
                }`}
                onClick={() => onNavigate({ type: 'project', projectId: project.id })}
              >
                <span className="project-dot" style={{ backgroundColor: project.color }} />
                <span className="project-nav-name">{project.name}</span>
                <span className="project-nav-count">
                  {project.task_count - project.completed_task_count}
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="sidebar-footer">
        <button type="button" className="user-pill" onClick={onOpenProfile}>
          <Avatar user={user} size={32} />
          <div className="user-pill-info">
            <div className="user-pill-name">{user.name}</div>
            <div className="user-pill-email">{user.email}</div>
          </div>
        </button>
        <button
          type="button"
          className="btn-icon"
          onClick={onLogout}
          title="Sign out"
        >
          <LogOut size={16} />
        </button>
      </div>
    </aside>
  )
}
