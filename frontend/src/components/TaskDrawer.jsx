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
      onChanged?.(task)
      onNotify?.(payload.status === 'done' ? `Completed ${task?.task_key || 'task'}` : 'Task updated')
    } catch (err) {
      setError(err.message || 'Update failed')
      onNotify?.(err.message || 'Update failed', 'error')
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

  async function handleAddChecklist(e) {
    e.preventDefault()
    if (!newCheckItem.trim() || !canEdit) return
    try {
      await api.addChecklistItem(taskId, newCheckItem.trim())
      setNewCheckItem('')
      await loadTask()
      onChanged?.(task)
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
      onChanged?.(task)
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDeleteChecklist(itemId) {
    if (!canEdit) return
    try {
      await api.deleteChecklistItem(taskId, itemId)
      await loadTask()
      onChanged?.(task)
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
      onChanged?.(task)
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDeleteComment(commentId) {
    try {
      await api.deleteComment(taskId, commentId)
      await loadTask()
      onChanged?.(task)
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
      onChanged?.(task)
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
      onChanged?.(task)
      onNotify?.(`Deleted ${task?.task_key || 'task'}`, 'info')
      onClose()
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not delete task', 'error')
    }
  }

  const isAdmin = currentUser?.role === 'admin'
  const isAssignee = Boolean(task && task.assignee_id === currentUser?.id)
  const assignableUsers = companyUsers
  const overdue = task ? isOverdue(task.due_date, task.status) : false
  const statusOptions =
    isAssignee || task?.status === 'done'
      ? TASK_STATUSES
      : TASK_STATUSES.filter((s) => s.id !== 'done')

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
            {canEdit && task && task.status !== 'done' && isAssignee && (
              <button
                type="button"
                className="btn-primary btn-sm"
                disabled={saving}
                onClick={handleCompleteTask}
              >
                <CheckCircle2 size={14} />
                <span>{saving ? 'Completing...' : 'Complete'}</span>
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
                  {statusOptions.map((s) => (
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

            <div className="drawer-section">
              <div className="drawer-section-title">Description</div>
              <textarea
                rows={4}
                className="drawer-textarea"
                value={description}
                disabled={!canEdit}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={handleSaveText}
                placeholder="Add description, scope notes, or acceptance criteria..."
              />
            </div>

            <div className="drawer-section">
              <div className="drawer-section-title">
                <CheckSquare size={14} />
                <span>
                  Checklist ({task.checklist_done}/{task.checklist_total})
                </span>
              </div>
              <div className="checklist-items">
                {task.checklist_items.map((item) => (
                  <div key={item.id} className="checklist-row">
                    <button
                      type="button"
                      className="check-toggle"
                      disabled={!canEdit}
                      onClick={() => handleToggleChecklist(item)}
                    >
                      {item.is_completed ? (
                        <CheckSquare size={16} className="checked-icon" />
                      ) : (
                        <Square size={16} />
                      )}
                      <span className={item.is_completed ? 'line-through' : ''}>
                        {item.title}
                      </span>
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        className="btn-icon xs"
                        onClick={() => handleDeleteChecklist(item.id)}
                      >
                        <X size={13} />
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
                    placeholder="Add checklist item..."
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

              <div className="comment-list">
                {task.comments.length === 0 ? (
                  <p className="muted-sm">No comments yet. Start the discussion below.</p>
                ) : (
                  task.comments.map((cmt) => {
                    const canDeleteComment = cmt.author_id === currentUser.id || isAdmin
                    return (
                      <div key={cmt.id} className="comment-card">
                        <div className="comment-head">
                          <div className="assignee-cell">
                            <Avatar user={cmt.author} size={22} />
                            <strong>{cmt.author.name}</strong>
                            <span className="muted-sm">
                              {formatTimestamp(cmt.created_at)}
                            </span>
                          </div>
                          {canDeleteComment && (
                            <button
                              type="button"
                              className="btn-icon xs"
                              onClick={() => handleDeleteComment(cmt.id)}
                              title="Delete comment"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                        <div className="comment-body">{cmt.content}</div>
                      </div>
                    )
                  })
                )}
              </div>

              {canEdit && (
                <form onSubmit={handleAddComment} className="comment-form">
                  <textarea
                    rows={2}
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder="Write a comment..."
                  />
                  <button type="submit" className="btn-primary btn-sm">
                    <Send size={13} />
                    <span>Post Comment</span>
                  </button>
                </form>
              )}
            </div>

            <div className="drawer-footer-meta">
              <span>Created by {task.creator.name}</span>
              <span>Updated {formatTimestamp(task.updated_at)}</span>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  )
}
