export const TASK_STATUSES = [
  { id: "backlog", label: "Backlog", color: "#64748b" },
  { id: "todo", label: "To Do", color: "#3b82f6" },
  { id: "in_progress", label: "In Progress", color: "#f59e0b" },
  { id: "in_review", label: "In Review", color: "#8b5cf6" },
  { id: "done", label: "Done", color: "#10b981" },
];

export const TASK_PRIORITIES = [
  { id: "urgent", label: "Urgent", color: "#ef4444" },
  { id: "high", label: "High", color: "#f97316" },
  { id: "medium", label: "Medium", color: "#eab308" },
  { id: "low", label: "Low", color: "#64748b" },
];

export const PROJECT_STATUSES = [
  { id: "active", label: "Active", color: "#10b981" },
  { id: "on_hold", label: "On Hold", color: "#f59e0b" },
  { id: "completed", label: "Completed", color: "#3b82f6" },
  { id: "archived", label: "Archived", color: "#64748b" },
];

export const BUG_STATUSES = [
  { id: "open", label: "Open", color: "#ef4444" },
  { id: "resolved", label: "Resolved", color: "#10b981" },
  { id: "retesting", label: "Retesting", color: "#f59e0b" },
];

export const BUG_SEVERITIES = [
  { id: "critical", label: "Critical", color: "#ef4444" },
  { id: "high", label: "High", color: "#f97316" },
  { id: "medium", label: "Medium", color: "#eab308" },
  { id: "low", label: "Low", color: "#64748b" },
];

export function getStatusMeta(status) {
  return TASK_STATUSES.find((s) => s.id === status) || TASK_STATUSES[1];
}

export function getPriorityMeta(priority) {
  return TASK_PRIORITIES.find((p) => p.id === priority) || TASK_PRIORITIES[2];
}

export function getProjectStatusMeta(status) {
  return PROJECT_STATUSES.find((s) => s.id === status) || PROJECT_STATUSES[0];
}

export function getBugStatusMeta(status) {
  return BUG_STATUSES.find((s) => s.id === status) || BUG_STATUSES[0];
}

export function getBugSeverityMeta(severity) {
  return BUG_SEVERITIES.find((s) => s.id === severity) || BUG_SEVERITIES[2];
}

export function getInitials(name) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function isOverdue(dueDate, status) {
  if (!dueDate || status === "done") return false;
  const today = new Date().toISOString().slice(0, 10);
  return dueDate < today;
}

export function isDueSoon(dueDate, status) {
  if (!dueDate || status === "done") return false;
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const cutoff = new Date(today.getTime() + 3 * 86400000)
    .toISOString()
    .slice(0, 10);
  return dueDate >= todayStr && dueDate <= cutoff;
}

export function formatShortDate(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatTimestamp(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function handleTiltMove(e, maxDeg = 4) {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const px = (e.clientX - rect.left) / rect.width;
  const py = (e.clientY - rect.top) / rect.height;
  const rx = ((0.5 - py) * maxDeg * 2).toFixed(2);
  const ry = ((px - 0.5) * maxDeg * 2).toFixed(2);
  el.style.setProperty("--tilt-x", `${rx}deg`);
  el.style.setProperty("--tilt-y", `${ry}deg`);
  el.style.setProperty("--glare-x", `${(px * 100).toFixed(1)}%`);
  el.style.setProperty("--glare-y", `${(py * 100).toFixed(1)}%`);
}

export function handleTiltLeave(e) {
  const el = e.currentTarget;
  el.style.removeProperty("--tilt-x");
  el.style.removeProperty("--tilt-y");
  el.style.removeProperty("--glare-x");
  el.style.removeProperty("--glare-y");
}
