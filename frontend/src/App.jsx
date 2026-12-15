import { useCallback, useEffect, useMemo, useState } from 'react'
import { Menu } from 'lucide-react'
import { api, getToken, setToken, setUnauthorizedHandler } from './api'
import AuthView from './components/AuthView'
import AddUserModal from './components/AddUserModal'
import AdminTasksView from './components/AdminTasksView'
import AdminUsersView from './components/AdminUsersView'
import ConfirmModal from './components/ConfirmModal'
import Cube3D from './components/Cube3D'
import MyTasksView from './components/MyTasksView'
import OverviewView from './components/OverviewView'
import ProjectModal from './components/ProjectModal'
import ProjectWorkspace from './components/ProjectWorkspace'
import Sidebar from './components/Sidebar'
import TaskDrawer from './components/TaskDrawer'
import ToastContainer from './components/ToastContainer'

export default function App() {
  const [user, setUser] = useState(null)
  const [booting, setBooting] = useState(Boolean(getToken()))
  const [projects, setProjects] = useState([])
  const [companyUsers, setCompanyUsers] = useState([])
  const [dashboard, setDashboard] = useState(null)
  const [route, setRoute] = useState({ type: 'overview' })
  const [selectedTaskId, setSelectedTaskId] = useState(null)
  const [projectModalState, setProjectModalState] = useState(null) // null | { project?: obj }
  const [addUserOpen, setAddUserOpen] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [refreshSignal, setRefreshSignal] = useState(0)
  const [toasts, setToasts] = useState([])
  const [confirmState, setConfirmState] = useState(null)
  const [theme, setTheme] = useState(() => localStorage.getItem('pm_theme') || 'dark')

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const notify = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev.slice(-3), { id, message, type }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3600)
  }, [])

  const requestConfirm = useCallback((options) => {
    return new Promise((resolve) => {
      setConfirmState({ ...options, resolve })
    })
  }, [])

  function handleConfirmResult(confirmed) {
    if (!confirmState) return
    const { resolve } = confirmState
    setConfirmState(null)
    resolve(confirmed)
  }

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('pm_theme', theme)
  }, [theme])

  const handleLogout = useCallback(() => {
    setToken(null)
    setUser(null)
    setProjects([])
    setCompanyUsers([])
    setDashboard(null)
    setSelectedTaskId(null)
    setRoute({ type: 'overview' })
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(handleLogout)
  }, [handleLogout])

  const loadWorkspaceData = useCallback(async () => {
    const [projList, dashData, usersList] = await Promise.all([
      api.listProjects(),
      api.getDashboard(),
      api.searchUsers(''),
    ])
    setProjects(projList)
    setDashboard(dashData)
    setCompanyUsers(usersList)
    return projList
  }, [])

  useEffect(() => {
    const token = getToken()
    if (!token) return
    let cancelled = false
    async function init() {
      try {
        const me = await api.getMe()
        if (cancelled) return
        setUser(me)
        await loadWorkspaceData()
      } catch {
        if (!cancelled) handleLogout()
      } finally {
        if (!cancelled) setBooting(false)
      }
    }
    init()
    return () => {
      cancelled = true
    }
  }, [handleLogout, loadWorkspaceData])

  async function handleAuthSuccess(token) {
    setToken(token)
    setBooting(true)
    try {
      const me = await api.getMe()
      setUser(me)
      await loadWorkspaceData()
    } finally {
      setBooting(false)
    }
  }

  async function refreshAll(leftCurrentProject = false) {
    const list = await loadWorkspaceData()
    setRefreshSignal((n) => n + 1)
    if (leftCurrentProject) {
      setRoute({ type: 'overview' })
      return
    }
    if (route.type === 'project' && !list.some((p) => p.id === route.projectId)) {
      setRoute({ type: 'overview' })
    }
  }

  async function handleSaveProject(payload) {
    if (projectModalState?.project) {
      await api.updateProject(projectModalState.project.id, payload)
      await refreshAll()
      notify(`Updated "${payload.name}"`)
    } else {
      const created = await api.createProject(payload)
      await refreshAll()
      setRoute({ type: 'project', projectId: created.id })
      notify(`Created project "${created.name}"`)
    }
  }

  async function handleDeleteProject(project) {
    const ok = await requestConfirm({
      title: 'Delete Project',
      message: `Delete "${project.name}" and all of its tasks permanently? This cannot be undone.`,
      confirmLabel: 'Delete Project',
      danger: true,
    })
    if (!ok) return
    await api.deleteProject(project.id)
    setSelectedTaskId(null)
    await refreshAll(true)
    notify(`Deleted project "${project.name}"`, 'info')
  }

  const activeProject = useMemo(() => {
    if (route.type !== 'project') return null
    return projects.find((p) => p.id === route.projectId) || null
  }, [projects, route])

  const drawerProject = useMemo(() => {
    if (activeProject) return activeProject
    if (!selectedTaskId || !dashboard) return null
    const task = dashboard.my_tasks.find((t) => t.id === selectedTaskId)
    if (!task) return null
    return projects.find((p) => p.id === task.project_id) || null
  }, [activeProject, selectedTaskId, dashboard, projects])

  const isAdmin = user?.role === 'admin'

  if (booting) {
    return (
      <div className="boot-screen">
        <Cube3D size={36} variant="loader" />
        <p>Loading ProjectFlow...</p>
      </div>
    )
  }

  if (!user) {
    return <AuthView onAuthSuccess={handleAuthSuccess} />
  }

  return (
    <div className={`app-shell ${mobileSidebarOpen ? 'sidebar-open' : ''}`}>
      <div
        className="mobile-backdrop"
        onClick={() => setMobileSidebarOpen(false)}
      />

      <Sidebar
        user={user}
        projects={projects}
        activeRoute={route}
        onNavigate={(nextRoute) => {
          setRoute(nextRoute)
          setMobileSidebarOpen(false)
        }}
        onNewProject={() => {
          setProjectModalState({})
          setMobileSidebarOpen(false)
        }}
        onAddUser={() => {
          setAddUserOpen(true)
          setMobileSidebarOpen(false)
        }}
        onLogout={handleLogout}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      <main className="main-area">
        <div className="mobile-bar">
          <button
            type="button"
            className="btn-icon"
            onClick={() => setMobileSidebarOpen((v) => !v)}
          >
            <Menu size={20} />
          </button>
          <span className="mobile-bar-title">
            {activeProject
              ? activeProject.name
              : route.type === 'my-tasks'
                ? 'My Tasks'
                : route.type === 'admin-users'
                  ? 'Team & Users'
                  : route.type === 'admin-tasks'
                    ? 'All Tasks'
                    : 'Overview'}
          </span>
        </div>

        {isAdmin && route.type === 'admin-users' ? (
          <AdminUsersView
            currentUser={user}
            refreshSignal={refreshSignal}
            onAddUser={() => setAddUserOpen(true)}
            onSelectProject={(projectId) => setRoute({ type: 'project', projectId })}
            onSelectTask={(taskId) => setSelectedTaskId(taskId)}
            onWorkspaceChanged={refreshAll}
            onNotify={notify}
            onConfirm={requestConfirm}
          />
        ) : isAdmin && route.type === 'admin-tasks' ? (
          <AdminTasksView
            projects={projects}
            companyUsers={companyUsers}
            refreshSignal={refreshSignal}
            onSelectTask={(taskId) => setSelectedTaskId(taskId)}
            onSelectProject={(projectId) => setRoute({ type: 'project', projectId })}
            onWorkspaceChanged={refreshAll}
            onNotify={notify}
          />
        ) : route.type === 'project' && activeProject ? (
          <ProjectWorkspace
            project={activeProject}
            companyUsers={companyUsers}
            currentUser={user}
            refreshSignal={refreshSignal}
            onSelectTask={(taskId) => setSelectedTaskId(taskId)}
            onEditProject={() => setProjectModalState({ project: activeProject })}
            onDeleteProject={() => handleDeleteProject(activeProject)}
            onAddUser={() => setAddUserOpen(true)}
            onProjectsChanged={refreshAll}
            onNotify={notify}
            onConfirm={requestConfirm}
          />
        ) : route.type === 'my-tasks' ? (
          <MyTasksView
            isAdmin={isAdmin}
            refreshSignal={refreshSignal}
            onSelectTask={(taskId) => setSelectedTaskId(taskId)}
            onSelectProject={(projectId) => setRoute({ type: 'project', projectId })}
            onChanged={refreshAll}
            onNotify={notify}
          />
        ) : (
          <OverviewView
            dashboard={dashboard}
            projects={projects}
            isAdmin={isAdmin}
            onSelectProject={(projectId) => setRoute({ type: 'project', projectId })}
            onSelectTask={(taskId) => setSelectedTaskId(taskId)}
            onNewProject={() => setProjectModalState({})}
          />
        )}
      </main>

      {selectedTaskId && (
        <TaskDrawer
          taskId={selectedTaskId}
          companyUsers={companyUsers}
          projectMembers={drawerProject?.members || []}
          projectLabels={drawerProject?.labels || []}
          currentUser={user}
          canEdit={drawerProject ? drawerProject.my_role !== 'viewer' : true}
          onClose={() => setSelectedTaskId(null)}
          onChanged={refreshAll}
          onNotify={notify}
          onConfirm={requestConfirm}
        />
      )}

      {isAdmin && projectModalState && (
        <ProjectModal
          project={projectModalState.project}
          onClose={() => setProjectModalState(null)}
          onSave={handleSaveProject}
        />
      )}

      {isAdmin && addUserOpen && (
        <AddUserModal
          onClose={() => setAddUserOpen(false)}
          onCreated={(created) => {
            loadWorkspaceData()
            if (created?.email) {
              notify(`Account created for ${created.email}`)
            }
          }}
        />
      )}

      {confirmState && (
        <ConfirmModal
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          cancelLabel={confirmState.cancelLabel}
          danger={confirmState.danger}
          onConfirm={() => handleConfirmResult(true)}
          onCancel={() => handleConfirmResult(false)}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
