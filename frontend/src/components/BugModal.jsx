import { useState } from 'react'
import { Bug, X } from 'lucide-react'
import { BUG_SEVERITIES } from '../constants'

export default function BugModal({ project, onClose, onCreate }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [severity, setSeverity] = useState('medium')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      await onCreate({
        title: title.trim(),
        description: description.trim() || null,
        severity,
      })
      onClose()
    } catch (err) {
      setError(err.message || 'Could not report bug')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="panel-title-icon">
            <Bug size={18} />
            <h2>Report Bug in {project.name}</h2>
          </div>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <label className="field">
            <span>Bug Title</span>
            <input
              type="text"
              required
              maxLength={250}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Login redirect fails on expired token"
              autoFocus
            />
          </label>

          <label className="field">
            <span>Severity</span>
            <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
              {BUG_SEVERITIES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Description / Steps to Reproduce</span>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Steps to reproduce, expected behavior, actual behavior..."
            />
          </label>

          {error && <div className="alert-error">{error}</div>}

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Submitting...' : 'Report Bug'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
