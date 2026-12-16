import { useCallback, useEffect, useState } from 'react'
import {
  Bug,
  CheckCircle2,
  FlaskConical,
  MessageSquare,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { api } from '../api'
import {
  BUG_SEVERITIES,
  formatTimestamp,
  getBugStatusMeta,
} from '../constants'
import Avatar from './Avatar'

export default function BugDrawer({
  bugId,
  currentUser,
  onClose,
  onChanged,
  onNotify,
  onConfirm,
}) {
  const [bug, setBug] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [newComment, setNewComment] = useState('')
  const [saving, setSaving] = useState(false)

  const loadBug = useCallback(async () => {
    try {
      const data = await api.getBug(bugId)
      setBug(data)
      setTitle(data.title)
      setDescription(data.description || '')
      setError('')
    } catch (err) {
      setError(err.message || 'Could not load bug')
    } finally {
      setLoading(false)
    }
  }, [bugId])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    let cancelled = false
    api
      .getBug(bugId)
      .then((data) => {
        if (!cancelled) {
          setBug(data)
          setTitle(data.title)
          setDescription(data.description || '')
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load bug')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [bugId])

  async function patchBug(payload) {
    setSaving(true)
    setError('')
    try {
      await api.updateBug(bugId, payload)
      await loadBug()
      onChanged?.()
      onNotify?.('Bug updated')
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not update bug', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveText() {
    if (!bug) return
    const trimmedTitle = title.trim()
    const normalizedDesc = description.trim() || null
    if (!trimmedTitle) {
      setTitle(bug.title)
      return
    }
    if (trimmedTitle === bug.title && normalizedDesc === (bug.description || null)) {
      return
    }
    await patchBug({ title: trimmedTitle, description: normalizedDesc })
  }

  async function handleAction(actionFn, message) {
    setSaving(true)
    setError('')
    try {
      await actionFn(bugId)
      await loadBug()
      onChanged?.()
      onNotify?.(message)
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Action failed', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    const ok = await onConfirm?.({
      title: 'Delete Bug',
      message: `Delete bug "${bug.bug_key} - ${bug.title}" permanently?`,
      confirmLabel: 'Delete Bug',
      danger: true,
    })
    if (!ok) return
    try {
      await api.deleteBug(bugId)
      onChanged?.()
      onNotify?.(`Deleted ${bug.bug_key}`, 'info')
      onClose()
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not delete bug', 'error')
    }
  }

  async function handleAddComment(e) {
    e.preventDefault()
    if (!newComment.trim()) return
    setError('')
    try {
      await api.addBugComment(bugId, newComment.trim())
      setNewComment('')
      await loadBug()
      onChanged?.()
      onNotify?.('Comment posted')
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not post comment', 'error')
    }
  }

  async function handleDeleteComment(commentId) {
    try {
      await api.deleteBugComment(bugId, commentId)
      await loadBug()
      onChanged?.()
      onNotify?.('Comment deleted', 'info')
    } catch (err) {
      setError(err.message)
      onNotify?.(err.message || 'Could not delete comment', 'error')
    }
  }

  const isAdmin = currentUser?.role === 'admin'
  const canDeleteBug = Boolean(
    bug && (isAdmin || bug.reporter_id === currentUser?.id)
  )
  const statusMeta = bug ? getBugStatusMeta(bug.status) : null

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div className="drawer-key-row">
            <Bug size={15} />
            <span className="task-key">{bug?.bug_key || 'BUG'}</span>
            {statusMeta && (
              <span className="status-pill" style={{ color: statusMeta.color }}>
                {statusMeta.label}
              </span>
            )}
          </div>
          <div className="drawer-header-actions">
            {canDeleteBug && (
              <button
                type="button"
                className="btn-icon danger"
                onClick={handleDelete}
                title="Delete bug"
              >
                <Trash2 size={16} />
              </button>
            )}
            <button type="button" className="btn-icon" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="loading-box">Loading bug...</div>
        ) : error && !bug ? (
          <div className="alert-error">{error}</div>
        ) : bug ? (
          <div className="drawer-body">
            {error && <div className="alert-error">{error}</div>}

            <input
              type="text"
              className="drawer-title-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleSaveText}
            />

            <div className="bug-action-bar">
              {bug.status === 'open' && (
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  disabled={saving}
                  onClick={() =>
                    handleAction(api.resolveBug, `Marked ${bug.bug_key} as resolved`)
                  }
                >
                  <CheckCircle2 size={14} />
                  <span>Mark Resolved</span>
                </button>
              )}

              {bug.status === 'resolved' && (
                <>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={saving}
                    onClick={() =>
                      handleAction(api.retestBug, `Moved ${bug.bug_key} to retesting`)
                    }
                  >
                    <FlaskConical size={14} />
                    <span>Retest</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={saving}
                    onClick={() =>
                      handleAction(api.reopenBug, `Reopened ${bug.bug_key}`)
                    }
                  >
                    <RotateCcw size={14} />
                    <span>Reopen Bug</span>
                  </button>
                </>
              )}

              {bug.status === 'retesting' && (
                <>
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    disabled={saving}
                    onClick={() =>
                      handleAction(api.resolveBug, `Marked ${bug.bug_key} as resolved`)
                    }
                  >
                    <CheckCircle2 size={14} />
                    <span>Mark Resolved</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={saving}
                    onClick={() =>
                      handleAction(api.reopenBug, `Reopened ${bug.bug_key}`)
                    }
                  >
                    <RotateCcw size={14} />
                    <span>Reopen Bug</span>
                  </button>
                </>
              )}
            </div>

            <div className="drawer-meta-grid">
              <label className="field">
                <span>Severity</span>
                <select
                  value={bug.severity}
                  disabled={saving}
                  onChange={(e) => patchBug({ severity: e.target.value })}
                >
                  {BUG_SEVERITIES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <div className="field">
                <span>Reported By</span>
                <div className="assignee-cell bug-actor-box">
                  {bug.reporter && <Avatar user={bug.reporter} size={22} />}
                  <span className="muted-sm">
                    {bug.reporter ? bug.reporter.name : 'Unknown'}
                  </span>
                </div>
              </div>

              {bug.resolved_at && (
                <div className="field">
                  <span>Resolved</span>
                  <div className="muted-sm">
                    {bug.resolved_by ? `${bug.resolved_by.name} · ` : ''}
                    {formatTimestamp(bug.resolved_at)}
                  </div>
                </div>
              )}

              {bug.retested_at && (
                <div className="field">
                  <span>Last Retest</span>
                  <div className="muted-sm">
                    {bug.retested_by ? `${bug.retested_by.name} · ` : ''}
                    {formatTimestamp(bug.retested_at)}
                  </div>
                </div>
              )}
            </div>

            <div className="drawer-section">
              <div className="drawer-section-title">Description / Reproduction</div>
              <textarea
                rows={4}
                className="drawer-textarea"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={handleSaveText}
                placeholder="Describe steps to reproduce, expected vs. actual behavior..."
              />
            </div>

            <div className="drawer-section">
              <div className="drawer-section-title">
                <MessageSquare size={14} />
                <span>Comments ({bug.comments.length})</span>
              </div>

              <div className="comment-list">
                {bug.comments.length === 0 ? (
                  <p className="muted-sm">No comments yet. Add notes, logs, or retest results.</p>
                ) : (
                  bug.comments.map((cmt) => {
                    const canDeleteComment =
                      cmt.author_id === currentUser?.id || isAdmin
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

              <form onSubmit={handleAddComment} className="comment-form">
                <textarea
                  rows={2}
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder="Write a comment or retest result..."
                />
                <button type="submit" className="btn-primary btn-sm">
                  <Send size={13} />
                  <span>Post Comment</span>
                </button>
              </form>
            </div>

            <div className="drawer-footer-meta">
              <span>Created {formatTimestamp(bug.created_at)}</span>
              <span>Updated {formatTimestamp(bug.updated_at)}</span>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  )
}
