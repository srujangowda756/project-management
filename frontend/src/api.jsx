const API_BASE = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "pm_access_token";

let onUnauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorizedHandler = fn;
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function buildQuery(params) {
  if (!params) return "";
  const search = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "" && v !== false) {
      search.set(k, String(v));
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

function extractErrorMessage(data, fallback) {
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (Array.isArray(data.detail) && data.detail.length > 0) {
    return data.detail.map((d) => d.msg || JSON.stringify(d)).join(", ");
  }
  return fallback;
}

async function request(
  path,
  { method = "GET", body, params, isFormData = false } = {},
) {
  const token = getToken();
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE}${path}${buildQuery(params)}`, {
    method,
    headers,
    body:
      body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  if (res.status === 204) return null;

  let payload = null;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    payload = await res.json().catch(() => null);
  }

  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedHandler && path !== "/user/login") {
      onUnauthorizedHandler();
    }
    throw new Error(
      extractErrorMessage(payload, `Request failed (${res.status})`),
    );
  }

  return payload;
}

export const api = {
  // Auth & User
  login: (data) => request("/user/login", { method: "POST", body: data }),
  getMe: () => request("/user/me"),
  searchUsers: (q) => request("/projects/users/search", { params: { q } }),

  // Admin
  adminListUsers: (params) => request("/admin/users", { params }),
  adminGetUser: (userId, params) =>
    request(`/admin/users/${userId}`, { params }),
  adminGetUserActivities: (userId, params) =>
    request(`/admin/users/${userId}/activities`, { params }),
  adminListTasks: (params) => request("/admin/tasks", { params }),
  adminAddUser: (data) =>
    request("/admin/add-new-user", { method: "POST", body: data }),
  adminRemoveUser: (id) =>
    request("/admin/remove-user", { method: "POST", params: { id } }),

  // Dashboard & Projects
  getDashboard: () => request("/projects/dashboard"),
  listProjects: (params) => request("/projects", { params }),
  getProject: (id) => request(`/projects/${id}`),
  getProjectOverview: (id) => request(`/projects/${id}/overview`),
  createProject: (data) => request("/projects", { method: "POST", body: data }),
  updateProject: (id, data) =>
    request(`/projects/${id}`, { method: "PATCH", body: data }),
  deleteProject: (id) => request(`/projects/${id}`, { method: "DELETE" }),

  // Tasks
  listMyTasks: (params) => request("/tasks/my", { params }),
  listProjectTasks: (projectId, params) =>
    request(`/projects/${projectId}/tasks`, { params }),
  createTask: (projectId, data) =>
    request(`/projects/${projectId}/tasks`, { method: "POST", body: data }),
  getTask: (taskId) => request(`/tasks/${taskId}`),
  updateTask: (taskId, data) =>
    request(`/tasks/${taskId}`, { method: "PATCH", body: data }),
  completeTask: (taskId) =>
    request(`/tasks/${taskId}/complete`, { method: "POST" }),
  deleteTask: (taskId) => request(`/tasks/${taskId}`, { method: "DELETE" }),

  // Bugs
  listProjectBugs: (projectId, params) => request(`/projects/${projectId}/bugs`, { params }),
  createBug: (projectId, data) =>
    request(`/projects/${projectId}/bugs`, { method: 'POST', body: data }),
  getBug: (bugId) => request(`/bugs/${bugId}`),
  updateBug: (bugId, data) => request(`/bugs/${bugId}`, { method: 'PATCH', body: data }),
  resolveBug: (bugId) => request(`/bugs/${bugId}/resolve`, { method: 'POST' }),
  retestBug: (bugId) => request(`/bugs/${bugId}/retest`, { method: 'POST' }),
  reopenBug: (bugId) => request(`/bugs/${bugId}/reopen`, { method: 'POST' }),
  deleteBug: (bugId) => request(`/bugs/${bugId}`, { method: 'DELETE' }),
  addBugComment: (bugId, content) =>
    request(`/bugs/${bugId}/comments`, { method: 'POST', body: { content } }),
  deleteBugComment: (bugId, commentId) =>
    request(`/bugs/${bugId}/comments/${commentId}`, { method: 'DELETE' }),

  // Notes
  listNotes: (params) => request("/notes", { params }),
  getNote: (noteId) => request(`/notes/${noteId}`),
  createNote: (data) => request("/notes", { method: "POST", body: data }),
  updateNote: (noteId, data) =>
    request(`/notes/${noteId}`, { method: "PATCH", body: data }),
  deleteNote: (noteId) => request(`/notes/${noteId}`, { method: "DELETE" }),

  // Checklist
  addChecklistItem: (taskId, title) =>
    request(`/tasks/${taskId}/checklist`, { method: "POST", body: { title } }),
  updateChecklistItem: (taskId, itemId, data) =>
    request(`/tasks/${taskId}/checklist/${itemId}`, {
      method: "PATCH",
      body: data,
    }),
  deleteChecklistItem: (taskId, itemId) =>
    request(`/tasks/${taskId}/checklist/${itemId}`, { method: "DELETE" }),

  // Comments
  addComment: (taskId, content) =>
    request(`/tasks/${taskId}/comments`, { method: "POST", body: { content } }),
  deleteComment: (taskId, commentId) =>
    request(`/tasks/${taskId}/comments/${commentId}`, { method: "DELETE" }),
};
