import {
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Moon,
  Plus,
  Sun,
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
  onLogout,
  theme,
  onToggleTheme,
}) {
  const isAdmin = user.role === 'admin'

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <div className="brand-icon">
            <FolderKanban size={18} />
          </div>
          <div>
            <div className="brand-title">ProjectFlow</div>
            <div className="brand-sub">Company Workspace</div>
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

      {isAdmin && (
        <div className="sidebar-cta">
          <button type="button" className="btn-primary btn-full" onClick={onNewProject}>
            <Plus size={16} />
            <span>New Project</span>
          </button>
        </div>
      )}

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
      </nav>

      <div className="sidebar-sections">
        {isAdmin && (
          <div className="sidebar-section">
            <div className="section-label">
              <Users size={12} />
              <span>Admin Console</span>
            </div>
            <button
              type="button"
              className={`nav-item ${activeRoute.type === 'admin-users' ? 'active' : ''}`}
              onClick={() => onNavigate({ type: 'admin-users' })}
            >
              <Users size={16} />
              <span>Team &amp; Users</span>
            </button>
            <button
              type="button"
              className={`nav-item ${activeRoute.type === 'admin-tasks' ? 'active' : ''}`}
              onClick={() => onNavigate({ type: 'admin-tasks' })}
            >
              <ListChecks size={16} />
              <span>All Tasks</span>
            </button>
            <button type="button" className="nav-item" onClick={onAddUser}>
              <UserPlus size={16} />
              <span>Add User</span>
            </button>
          </div>
        )}

        <div className="sidebar-section">
          <div className="section-label">
            <FolderKanban size={12} />
            <span>Projects ({projects.length})</span>
          </div>
          {projects.length === 0 ? (
            <div className="sidebar-empty">No projects yet</div>
          ) : (
            projects.map((project) => (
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
        <div className="user-pill static">
          <Avatar user={user} size={32} />
          <div className="user-pill-info">
            <div className="user-pill-name">
              <span>{user.name}</span>
              {isAdmin && <span className="admin-tag">Admin</span>}
            </div>
            <div className="user-pill-email">{user.email}</div>
          </div>
        </div>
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
