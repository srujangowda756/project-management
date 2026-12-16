import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { Menu } from 'lucide-react'
import { api, getToken, setToken, setUnauthorizedHandler } from './api'
import AuthView from './components/AuthView'
import ConfirmModal from './components/ConfirmModal'
import Cube3D from './components/Cube3D'
import Sidebar from './components/Sidebar'
import ToastContainer from './components/ToastContainer'

const loadOverviewView = () => import('./components/OverviewView')
const OverviewView = lazy(loadOverviewView)
const MyTasksView = lazy(() => import('./components/MyTasksView'))
const NotepadView = lazy(() => import('./components/NotepadView'))
const ProjectWorkspace = lazy(() => import('./components/ProjectWorkspace'))
const AdminUsersView = lazy(() => import('./components/AdminUsersView'))
const AdminTasksView = lazy(() => import('./components/AdminTasksView'))
const TaskDrawer = lazy(() => import('./components/TaskDrawer'))
const ProjectModal = lazy(() => import('./components/ProjectModal'))
const AddUserModal = lazy(() => import('./components/AddUserModal'))

const PROJECTS_PAGE_SIZE = 24

function PageFallback() {
  return <div className="loading-box">Loading...</div>
}

export default function App() {
  const [user, setUser] = useState(null)
  const [booting, setBooting] = useState(Boolean(getToken()))
  const [projects, setProjects] = useState([])
  const [hasMoreProjects, setHasMoreProjects] = useState(false)
  const [loadingMoreProjects, setLoadingMoreProjects] = useState(false)
  const [projectById, setProjectById] = useState({})
  const [companyUsers, setCompanyUsers] = useState([])
  const [usersLoaded, setUsersLoaded] = useState(false)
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
    setHasMoreProjects(false)
    setProjectById({})
    setCompanyUsers([])
    setUsersLoaded(false)
    setDashboard(null)
    setSelectedTaskId(null)
    setRoute({ type: 'overview' })
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(handleLogout)
  }, [handleLogout])

  const loadWorkspaceData = useCallback(async () => {
    const [projList, dashData] = await Promise.all([
      api.listProjects({ limit: PROJECTS_PAGE_SIZE, offset: 0 }),
      api.getDashboard(),
    ])
    setProjects(projList)
    setHasMoreProjects(projList.length === PROJECTS_PAGE_SIZE)
    setDashboard(dashData)
    return projList
  }, [])

  const ensureCompanyUsers = useCallback(
    async (force = false) => {
      if (usersLoaded && !force) return
      const list = await api.searchUsers('')
      setCompanyUsers(list)
      setUsersLoaded(true)
    },
    [usersLoaded]
  )

  useEffect(() => {
    const token = getToken()
    if (!token) return
    let cancelled = false
    async function init() {
      loadOverviewView()
      try {
        const [me, projList, dashData] = await Promise.all([
          api.getMe(),
          api.listProjects({ limit: PROJECTS_PAGE_SIZE, offset: 0 }),
          api.getDashboard(),
        ])
        if (cancelled) return
        setUser(me)
        setProjects(projList)
        setHasMoreProjects(projList.length === PROJECTS_PAGE_SIZE)
        setDashboard(dashData)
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
  }, [handleLogout])

  async function handleAuthSuccess(token) {
    setToken(token)
    setBooting(true)
    loadOverviewView()
    try {
      const [me, projList, dashData] = await Promise.all([
        api.getMe(),
        api.listProjects({ limit: PROJECTS_PAGE_SIZE, offset: 0 }),
        api.getDashboard(),
      ])
      setUser(me)
      setProjects(projList)
      setHasMoreProjects(projList.length === PROJECTS_PAGE_SIZE)
      setDashboard(dashData)
    } finally {
      setBooting(false)
    }
  }

  async function handleLoadMoreProjects() {
    setLoadingMoreProjects(true)
    try {
      const next = await api.listProjects({
        limit: PROJECTS_PAGE_SIZE,
        offset: projects.length,
      })
      setProjects((prev) => {
        const seen = new Set(prev.map((p) => p.id))
        return [...prev, ...next.filter((p) => !seen.has(p.id))]
      })
      setHasMoreProjects(next.length === PROJECTS_PAGE_SIZE)
    } finally {
      setLoadingMoreProjects(false)
    }
  }

  const refreshProject = useCallback(async (projectId) => {
    if (!projectId) return null
    try {
      const updated = await api.getProject(projectId)
      setProjects((prev) =>
        prev.some((p) => p.id === updated.id)
          ? prev.map((p) => (p.id === updated.id ? updated : p))
          : prev
      )
      setProjectById((prev) => ({ ...prev, [updated.id]: updated }))
      return updated
    } catch {
      return null
    }
  }, [])

  const refreshDashboard = useCallback(async () => {
    const dashData = await api.getDashboard()
    setDashboard(dashData)
    return dashData
  }, [])

  const syncProjectAndDashboard = useCallback(
    async (projectId) => {
      await Promise.all([
        projectId ? refreshProject(projectId) : Promise.resolve(null),
        refreshDashboard(),
      ])
    },
    [refreshProject, refreshDashboard]
  )

  async function handleTaskMutated(task) {
    await syncProjectAndDashboard(task?.project_id)
    if (route.type !== 'overview') {
      setRefreshSignal((n) => n + 1)
    }
  }

  async function handleSaveProject(payload) {
    if (projectModalState?.project) {
      const pid = projectModalState.project.id
      await api.updateProject(pid, payload)
      await Promise.all([refreshProject(pid), refreshDashboard()])
      notify(`Updated "${payload.name}"`)
    } else {
      const created = await api.createProject(payload)
      const fresh = await api.getProject(created.id)
      setProjectById((prev) => ({ ...prev, [fresh.id]: fresh }))
      await loadWorkspaceData()
      setRoute({ type: 'project', projectId: fresh.id })
      notify(`Created project "${fresh.name}"`)
    }
  }

  async function handleDeleteProject(project) {
    const ok = await requestConfirm({
      title: 'Delete Project',
      message: `Delete "${project.name}" and all of its tasks permanently? This cannot be undone.`,
      confirmLabel: 'Delete Project',
      danger: true,
    })
    if (!ok) return false
    await api.deleteProject(project.id)
    setSelectedTaskId(null)
    setProjectById((prev) => {
      const next = { ...prev }
      delete next[project.id]
      return next
    })
    await loadWorkspaceData()
    setRoute({ type: 'overview' })
    notify(`Deleted project "${project.name}"`, 'info')
    return true
  }

  const activeProject = useMemo(() => {
    if (route.type !== 'project') return null
    return (
      projects.find((p) => p.id === route.projectId) ||
      projectById[route.projectId] ||
      null
    )
  }, [projects, projectById, route])

  const isAdmin = user?.role === 'admin'

  useEffect(() => {
    if (!user || route.type !== 'project' || !route.projectId) return
    if (
      projects.some((p) => p.id === route.projectId) ||
      projectById[route.projectId]
    ) {
      return
    }
    let cancelled = false
    api
      .getProject(route.projectId)
      .then((proj) => {
        if (!cancelled) {
          setProjectById((prev) => ({ ...prev, [proj.id]: proj }))
        }
      })
      .catch(() => {
        if (!cancelled) setRoute({ type: 'overview' })
      })
    return () => {
      cancelled = true
    }
  }, [user, route, projects, projectById])

  useEffect(() => {
    if (!isAdmin || usersLoaded) return
    if (route.type !== 'admin-tasks' && route.type !== 'project' && !selectedTaskId) {
      return
    }
    let cancelled = false
    api
      .searchUsers('')
      .then((list) => {
        if (!cancelled) {
          setCompanyUsers(list)
          setUsersLoaded(true)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isAdmin, usersLoaded, route.type, selectedTaskId])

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
        totalProjects={dashboard?.total_projects ?? projects.length}
        hasMoreProjects={hasMoreProjects}
        loadingMoreProjects={loadingMoreProjects}
        onLoadMoreProjects={handleLoadMoreProjects}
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
                : route.type === 'notes'
                  ? 'Notepad'
                  : route.type === 'admin-users'
                    ? 'Team & Users'
                    : route.type === 'admin-tasks'
                      ? 'All Tasks'
                      : 'Overview'}
          </span>
        </div>

        <Suspense fallback={<PageFallback />}>
          {isAdmin && route.type === 'admin-users' ? (
            <AdminUsersView
              currentUser={user}
              refreshSignal={refreshSignal}
              onAddUser={() => setAddUserOpen(true)}
              onSelectProject={(projectId) => setRoute({ type: 'project', projectId })}
              onSelectTask={(taskId) => setSelectedTaskId(taskId)}
              onProjectChanged={syncProjectAndDashboard}
              onUsersChanged={() => ensureCompanyUsers(true)}
              onNotify={notify}
              onConfirm={requestConfirm}
            />
          ) : isAdmin && route.type === 'admin-tasks' ? (
            <AdminTasksView
              currentUser={user}
              companyUsers={companyUsers}
              refreshSignal={refreshSignal}
              onSelectTask={(taskId) => setSelectedTaskId(taskId)}
              onSelectProject={(projectId) => setRoute({ type: 'project', projectId })}
              onProjectChanged={syncProjectAndDashboard}
              onNotify={notify}
            />
          ) : route.type === 'project' ? (
            activeProject ? (
              <ProjectWorkspace
                key={activeProject.id}
                project={activeProject}
                companyUsers={companyUsers}
                currentUser={user}
                refreshSignal={refreshSignal}
                onSelectTask={(taskId) => setSelectedTaskId(taskId)}
                onEditProject={() => setProjectModalState({ project: activeProject })}
                onRefreshProject={syncProjectAndDashboard}
                onNotify={notify}
                onConfirm={requestConfirm}
              />
            ) : (
              <div className="loading-box">Loading project...</div>
            )
          ) : route.type === 'my-tasks' ? (
            <MyTasksView
              isAdmin={isAdmin}
              refreshSignal={refreshSignal}
              onSelectTask={(taskId) => setSelectedTaskId(taskId)}
              onSelectProject={(projectId) => setRoute({ type: 'project', projectId })}
              onProjectChanged={syncProjectAndDashboard}
              onNotify={notify}
            />
          ) : route.type === 'notes' ? (
            <NotepadView onNotify={notify} onConfirm={requestConfirm} />
          ) : (
            <OverviewView
              dashboard={dashboard}
              projects={projects}
              totalProjects={dashboard?.total_projects ?? projects.length}
              hasMoreProjects={hasMoreProjects}
              loadingMoreProjects={loadingMoreProjects}
              onLoadMoreProjects={handleLoadMoreProjects}
              isAdmin={isAdmin}
              onSelectProject={(projectId) => setRoute({ type: 'project', projectId })}
              onSelectTask={(taskId) => setSelectedTaskId(taskId)}
              onNewProject={() => setProjectModalState({})}
            />
          )}
        </Suspense>
      </main>

      <Suspense fallback={null}>
        {selectedTaskId && (
          <TaskDrawer
            taskId={selectedTaskId}
            companyUsers={companyUsers}
            currentUser={user}
            onClose={() => setSelectedTaskId(null)}
            onChanged={handleTaskMutated}
            onNotify={notify}
            onConfirm={requestConfirm}
          />
        )}

        {isAdmin && projectModalState && (
          <ProjectModal
            project={projectModalState.project}
            onClose={() => setProjectModalState(null)}
            onSave={handleSaveProject}
            onDelete={
              projectModalState.project
                ? () => handleDeleteProject(projectModalState.project)
                : null
            }
          />
        )}

        {isAdmin && addUserOpen && (
          <AddUserModal
            onClose={() => setAddUserOpen(false)}
            onCreated={(created) => {
              ensureCompanyUsers(true)
              if (route.type === 'admin-users') {
                setRefreshSignal((n) => n + 1)
              }
              if (created?.email) {
                notify(`Account created for ${created.email}`)
              }
            }}
          />
        )}
      </Suspense>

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
