import { useState } from 'react'
import { X } from 'lucide-react'
import { COLOR_SWATCHES, PROJECT_STATUSES } from '../constants'

export default function ProjectModal({ project, onClose, onSave }) {
  const isEdit = Boolean(project)
  const [name, setName] = useState(project?.name || '')
  const [key, setKey] = useState(project?.key || '')
  const [description, setDescription] = useState(project?.description || '')
  const [color, setColor] = useState(project?.color || COLOR_SWATCHES[0])
  const [status, setStatus] = useState(project?.status || 'active')
  const [dueDate, setDueDate] = useState(project?.due_date || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        color,
        status,
        due_date: dueDate || null,
      }
      if (key.trim()) {
        payload.key = key.trim().toUpperCase()
      }
      await onSave(payload)
      onClose()
    } catch (err) {
      setError(err.message || 'Could not save project')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{isEdit ? 'Edit Project' : 'Create Project'}</h2>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <div className="form-row">
            <label className="field flex-2">
              <span>Project Name</span>
              <input
                type="text"
                required
                maxLength={150}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Mobile App Launch"
                autoFocus
              />
            </label>
            <label className="field flex-1">
              <span>Key (optional)</span>
              <input
                type="text"
                maxLength={10}
                value={key}
                onChange={(e) => setKey(e.target.value.toUpperCase())}
                placeholder="AUTO"
              />
            </label>
          </div>

          <label className="field">
            <span>Description</span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Goals, scope, or notes for this project..."
            />
          </label>

          <div className="form-row">
            <label className="field flex-1">
              <span>Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {PROJECT_STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field flex-1">
              <span>Target Due Date</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
          </div>

          <div className="field">
            <span>Project Color</span>
            <div className="swatch-row">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  className={`swatch ${color === swatch ? 'selected' : ''}`}
                  style={{ backgroundColor: swatch }}
                  onClick={() => setColor(swatch)}
                  aria-label={`Color ${swatch}`}
                />
              ))}
            </div>
          </div>

          {error && <div className="alert-error">{error}</div>}

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
