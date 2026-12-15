import { useCallback, useEffect, useState } from 'react'
import {
  CheckCircle2,
  CheckSquare,
  MessageSquare,
  Plus,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import { api } from '../api'
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  formatTimestamp,
  isOverdue,
} from '../constants'
import Avatar from './Avatar'

export default function TaskDrawer({
  taskId,
  companyUsers = [],
  projectMembers = [],
  projectLabels = [],
  currentUser,
  canEdit = true,
  onClose,
  onChanged,
  onNotify,
  onConfirm,
}) {
  const [task, setTask] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [newCheckItem, setNewCheckItem] = useState('')
  const [newComment, setNewComment] = useState('')
  const [saving, setSaving] = useState(false)

  const loadTask = useCallback(async () => {
    try {
      const data = await api.getTask(taskId)
      setTask(data)
      setTitle(data.title)
      setDescription(data.description || '')
      setError('')
    } catch (err) {
      setError(err.message || 'Could not load task')
    } finally {
      setLoading(false)
    }
  }, [taskId])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    let cancelled = false
    api
      .getTask(taskId)
      .then((data) => {
        if (!cancelled) {
          setTask(data)
          setTitle(data.title)
          setDescription(data.description || '')
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load task')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [taskId])

  async function patchTask(payload) {
    setSaving(true)
    setError('')
    try {
      await api.updateTask(taskId, payload)
      await loadTask()
      onChanged?.()
    } catch (err) {
      setError(err.message || 'Update failed')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveText() {
    if (!task) return
    const trimmed = title.trim()
    if (!trimmed) return
    if (trimmed === task.title && (description || '') === (task.description || '')) return
    await patchTask({ title: trimmed, description: description.trim() || null })
  }

  async function handleToggleLabel(labelId) {
    if (!task || !canEdit) return
    const existing = task.labels.map((l) => l.id)
    const next = existing.includes(labelId)
      ? existing.filter((id) => id !== labelId)
      : [...existing, labelId]
    await patchTask({ label_ids: next })
  }

  async function handleAddChecklist(e) {
    e.preventDefault()
    if (!newCheckItem.trim() || !canEdit) return
    try {
      await api.addChecklistItem(taskId, newCheckItem.trim())
      setNewCheckItem('')
      await loadTask()
      onChanged?.()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleToggleChecklist(item) {
    if (!canEdit) return
    try {
      await api.updateChecklistItem(taskId, item.id, {
        is_completed: !item.is_completed,
      })
      await loadTask()
      onChanged?.()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDeleteChecklist(itemId) {
    if (!canEdit) return
    try {
      await api.deleteChecklistItem(taskId, itemId)
      await loadTask()
      onChanged?.()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleAddComment(e) {
    e.preventDefault()
    if (!newComment.trim() || !canEdit) return
    try {
      await api.addComment(taskId, newComment.trim())
      setNewComment('')
      await loadTask()
      onChanged?.()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDeleteComment(commentId) {
    try {
      await api.deleteComment(taskId, commentId)
      await loadTask()
      onChanged?.()
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleCompleteTask() {
    if (!canEdit) return
    setSaving(true)
    setError('')
    try {
      await api.completeTask(taskId)
      onChanged?.()
      onNotify?.(`Completed ${task?.task_key || 'task'}`)
      if (!isAdmin) {
        onClose()
      } else {
        await loadTask()
      }
    } catch (err) {
      setError(err.message || 'Could not complete task')
      onNotify?.(err.message || 'Could not complete task', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteTask() {
    const ok = await onConfirm?.({
      title: 'Delete Task',
      message: `Delete ${task?.task_key || 'this task'} permanently? This cannot be undone.`,
      confirmLabel: 'Delete Task',
      danger: true,
    })
    if (!ok) return
    try {
      await api.deleteTask(taskId)
      onChanged?.()
      onNotify?.(`Deleted ${task?.task_key || 'task'}`, 'info')
      onClose()
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not delete task', 'error')
    }
  }

  const isAdmin = currentUser?.role === 'admin'
  const assignableUsers =
    companyUsers.length > 0 ? companyUsers : projectMembers.map((m) => m.user)
  const labels = projectLabels.length > 0 ? projectLabels : task?.labels || []
  const overdue = task ? isOverdue(task.due_date, task.status) : false

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-key-row">
            {task && (
              <>
                <span
                  className="project-key-pill"
                  style={{
                    backgroundColor: `${task.project_color}20`,
                    color: task.project_color,
                  }}
                >
                  {task.task_key}
                </span>
                <span className="muted-sm">{task.project_name}</span>
              </>
            )}
          </div>
          <div className="drawer-actions">
            {canEdit && task && task.status !== 'done' && (
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={saving}
                onClick={handleCompleteTask}
              >
                <CheckCircle2 size={14} />
                <span>Complete</span>
              </button>
            )}
            {isAdmin && canEdit && task && (
              <button
                type="button"
                className="btn-icon danger"
                onClick={handleDeleteTask}
                title="Delete task"
              >
                <Trash2 size={16} />
              </button>
            )}
            <button type="button" className="btn-icon" onClick={onClose} title="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        {loading && !task ? (
          <div className="loading-box">Loading task details...</div>
        ) : error && !task ? (
          <div className="drawer-body">
            <div className="alert-error">{error}</div>
          </div>
        ) : task ? (
          <div className="drawer-body">
            {error && <div className="alert-error">{error}</div>}
            {task.status === 'done' && task.completed_at && (
              <div className="completion-banner">
                <CheckCircle2 size={16} />
                <span>Completed on {formatTimestamp(task.completed_at)}</span>
              </div>
            )}

            <input
              type="text"
              className="drawer-title-input"
              value={title}
              disabled={!canEdit}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleSaveText}
            />

            <div className="drawer-meta-grid">
              <label className="field">
                <span>Status</span>
                <select
                  value={task.status}
                  disabled={!canEdit || saving}
                  onChange={(e) => patchTask({ status: e.target.value })}
                >
                  {TASK_STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Priority</span>
                <select
                  value={task.priority}
                  disabled={!canEdit || saving}
                  onChange={(e) => patchTask({ priority: e.target.value })}
                >
                  {TASK_PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Assignee {!isAdmin && '(Admin only)'}</span>
                <select
                  value={task.assignee_id || ''}
                  disabled={!canEdit || !isAdmin || saving}
                  onChange={(e) =>
                    patchTask({ assignee_id: e.target.value ? e.target.value : null })
                  }
                >
                  <option value="">Unassigned</option>
                  {assignableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                  {task.assignee &&
                    !assignableUsers.some((u) => u.id === task.assignee.id) && (
                      <option value={task.assignee.id}>{task.assignee.name}</option>
                    )}
                </select>
                {task.assignee && task.assignee_time && (
                  <span className="muted-sm">
                    Assigned {formatTimestamp(task.assignee_time)}
                  </span>
                )}
              </label>

              <label className="field">
                <span>Due Date {overdue && <em className="overdue-tag">Overdue</em>}</span>
                <input
                  type="date"
                  value={task.due_date || ''}
                  disabled={!canEdit || saving}
                  onChange={(e) =>
                    patchTask({ due_date: e.target.value ? e.target.value : null })
                  }
                />
              </label>
            </div>

            {labels.length > 0 && (
              <div className="drawer-section">
                <div className="drawer-section-title">Labels</div>
                <div className="label-picker">
                  {labels.map((lbl) => {
                    const active = task.labels.some((l) => l.id === lbl.id)
                    return (
                      <button
                        key={lbl.id}
                        type="button"
                        disabled={!canEdit}
                        className={`label-chip selectable ${active ? 'selected' : ''}`}
                        style={{
                          borderColor: lbl.color,
                          backgroundColor: active ? `${lbl.color}25` : 'transparent',
                          color: lbl.color,
                        }}
                        onClick={() => handleToggleLabel(lbl.id)}
                      >
                        {lbl.name}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="drawer-section">
              <div className="drawer-section-title">Description</div>
              <textarea
                rows={4}
                className="drawer-textarea"
                value={description}
                disabled={!canEdit}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={handleSaveText}
                placeholder="Add details, links, or notes..."
              />
            </div>

            <div className="drawer-section">
              <div className="drawer-section-title">
                <CheckSquare size={14} />
                <span>
                  Checklist ({task.checklist_done}/{task.checklist_total})
                </span>
              </div>

              {task.checklist_total > 0 && (
                <div className="progress-track compact">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.round((task.checklist_done / task.checklist_total) * 100)}%`,
                    }}
                  />
                </div>
              )}

              <div className="checklist-items">
                {task.checklist_items.map((item) => (
                  <div key={item.id} className="checklist-row">
                    <button
                      type="button"
                      className={`checklist-toggle ${item.is_completed ? 'done' : ''}`}
                      disabled={!canEdit}
                      onClick={() => handleToggleChecklist(item)}
                    >
                      {item.is_completed ? <CheckSquare size={16} /> : <Square size={16} />}
                      <span>{item.title}</span>
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn-icon xs"
                        onClick={() => handleDeleteChecklist(item.id)}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {canEdit && (
                <form onSubmit={handleAddChecklist} className="inline-add-form">
                  <input
                    type="text"
                    value={newCheckItem}
                    onChange={(e) => setNewCheckItem(e.target.value)}
                    placeholder="Add a checklist item..."
                  />
                  <button type="submit" className="btn-secondary btn-sm">
                    <Plus size={14} />
                    <span>Add</span>
                  </button>
                </form>
              )}
            </div>

            <div className="drawer-section">
              <div className="drawer-section-title">
                <MessageSquare size={14} />
                <span>Comments ({task.comments.length})</span>
              </div>

              <div className="comments-list">
                {task.comments.length === 0 ? (
                  <p className="muted-sm">No comments yet.</p>
                ) : (
                  task.comments.map((comment) => (
                    <div key={comment.id} className="comment-card">
                      <Avatar user={comment.author} size={26} />
                      <div className="comment-body">
                        <div className="comment-head">
                          <strong>{comment.author.name}</strong>
                          <span className="muted-sm">
                            {formatTimestamp(comment.created_at)}
                          </span>
                          {comment.author_id === currentUser.id && (
                            <button
                              type="button"
                              className="btn-icon xs"
                              onClick={() => handleDeleteComment(comment.id)}
                              title="Delete comment"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                        <p>{comment.content}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {canEdit && (
                <form onSubmit={handleAddComment} className="inline-add-form">
                  <input
                    type="text"
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Write a comment..."
                  />
                  <button type="submit" className="btn-primary btn-sm">
                    <Send size={14} />
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  )
}
