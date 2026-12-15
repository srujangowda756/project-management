import { useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Moon,
  Plus,
  Search,
  StickyNote,
  Sun,
  Users,
} from "lucide-react";
import { api } from "../api";
import { useDebouncedValue } from "../useDebouncedValue";
import Avatar from "./Avatar";
import Cube3D from "./Cube3D";

export default function Sidebar({
  user,
  projects,
  totalProjects,
  hasMoreProjects = false,
  loadingMoreProjects = false,
  onLoadMoreProjects,
  activeRoute,
  onNavigate,
  onNewProject,
  onLogout,
  theme,
  onToggleTheme,
}) {
  const isAdmin = user.role === "admin";
  const [projectSearch, setProjectSearch] = useState("");
  const debouncedQuery = useDebouncedValue(projectSearch, 250);
  const [remoteProjects, setRemoteProjects] = useState([]);
  const [searchingRemote, setSearchingRemote] = useState(false);

  const trimmedQuery = debouncedQuery.trim();
  const useRemoteSearch = Boolean(trimmedQuery && hasMoreProjects);

  useEffect(() => {
    if (!useRemoteSearch) return;
    let cancelled = false;
    api
      .listProjects({ q: trimmedQuery, limit: 25, offset: 0 })
      .then((list) => {
        if (!cancelled) setRemoteProjects(list);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setSearchingRemote(false);
      });
    return () => {
      cancelled = true;
    };
  }, [useRemoteSearch, trimmedQuery]);

  const visibleProjects = useMemo(() => {
    if (!trimmedQuery) return projects;
    if (useRemoteSearch) return remoteProjects;
    const q = trimmedQuery.toLowerCase();
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.key.toLowerCase().includes(q),
    );
  }, [projects, remoteProjects, trimmedQuery, useRemoteSearch]);

  const projectCount = totalProjects ?? projects.length;

  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <div className="sidebar-brand">
          <div className="brand-icon">
            <Cube3D size={16} variant="brand" />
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
          title={
            theme === "dark" ? "Switch to light mode" : "Switch to dark mode"
          }
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      {isAdmin && (
        <div className="sidebar-cta">
          <button
            type="button"
            className="btn-primary btn-full"
            onClick={onNewProject}
          >
            <Plus size={16} />
            <span>New Project</span>
          </button>
        </div>
      )}

      <nav className="sidebar-nav">
        <button
          type="button"
          className={`nav-item ${activeRoute.type === "overview" ? "active" : ""}`}
          onClick={() => onNavigate({ type: "overview" })}
        >
          <LayoutDashboard size={16} />
          <span>Overview</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeRoute.type === "my-tasks" ? "active" : ""}`}
          onClick={() => onNavigate({ type: "my-tasks" })}
        >
          <CheckSquare size={16} />
          <span>My Tasks</span>
        </button>
        <button
          type="button"
          className={`nav-item ${activeRoute.type === "notes" ? "active" : ""}`}
          onClick={() => onNavigate({ type: "notes" })}
        >
          <StickyNote size={16} />
          <span>Notepad</span>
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
              className={`nav-item ${activeRoute.type === "admin-users" ? "active" : ""}`}
              onClick={() => onNavigate({ type: "admin-users" })}
            >
              <Users size={16} />
              <span>Team &amp; Users</span>
            </button>
            <button
              type="button"
              className={`nav-item ${activeRoute.type === "admin-tasks" ? "active" : ""}`}
              onClick={() => onNavigate({ type: "admin-tasks" })}
            >
              <ListChecks size={16} />
              <span>All Tasks</span>
            </button>
          </div>
        )}

        <div className="sidebar-section">
          <div className="section-label">
            <FolderKanban size={12} />
            <span>Projects ({projectCount})</span>
          </div>
          {projectCount > 8 && (
            <div className="sidebar-search">
              <Search size={13} />
              <input
                type="search"
                value={projectSearch}
                onChange={(e) => {
                  const next = e.target.value;
                  setProjectSearch(next);
                  if (next.trim() && hasMoreProjects) {
                    setSearchingRemote(true);
                  }
                }}
                placeholder="Filter projects..."
              />
            </div>
          )}
          {searchingRemote && useRemoteSearch ? (
            <div className="sidebar-empty">Searching...</div>
          ) : visibleProjects.length === 0 ? (
            <div className="sidebar-empty">
              {trimmedQuery ? "No matching projects" : "No projects yet"}
            </div>
          ) : (
            <>
              {visibleProjects.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  className={`project-nav-item ${
                    activeRoute.type === "project" &&
                    activeRoute.projectId === project.id
                      ? "active"
                      : ""
                  }`}
                  onClick={() =>
                    onNavigate({ type: "project", projectId: project.id })
                  }
                >
                  <span
                    className="project-dot"
                    style={{ backgroundColor: project.color }}
                  />
                  <span className="project-nav-name">{project.name}</span>
                  <span className="project-nav-count">
                    {project.task_count - project.completed_task_count}
                  </span>
                </button>
              ))}
              {!trimmedQuery && hasMoreProjects && onLoadMoreProjects && (
                <button
                  type="button"
                  className="sidebar-load-more"
                  disabled={loadingMoreProjects}
                  onClick={onLoadMoreProjects}
                >
                  {loadingMoreProjects ? "Loading..." : "Load more projects"}
                </button>
              )}
            </>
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
  );
}
