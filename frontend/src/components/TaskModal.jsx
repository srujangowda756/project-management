import { useState } from 'react'
import { X } from 'lucide-react'
import { TASK_PRIORITIES, TASK_STATUSES } from '../constants'

export default function TaskModal({
  project,
  initialStatus = 'todo',
  onClose,
  onCreate,
}) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState(initialStatus)
  const [priority, setPriority] = useState('medium')
  const [dueDate, setDueDate] = useState('')
  const [assigneeId, setAssigneeId] = useState('')
  const [selectedLabels, setSelectedLabels] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function toggleLabel(labelId) {
    setSelectedLabels((prev) =>
      prev.includes(labelId) ? prev.filter((id) => id !== labelId) : [...prev, labelId]
    )
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      await onCreate({
        title: title.trim(),
        description: description.trim() || null,
        status,
        priority,
        due_date: dueDate || null,
        assignee_id: assigneeId || null,
        label_ids: selectedLabels,
      })
      onClose()
    } catch (err) {
      setError(err.message || 'Could not create task')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>New Task in {project.name}</h2>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <label className="field">
            <span>Task Title</span>
            <input
              type="text"
              required
              maxLength={250}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Design sprint planning board"
              autoFocus
            />
          </label>

          <label className="field">
            <span>Description</span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add acceptance criteria, links, or notes..."
            />
          </label>

          <div className="form-row">
            <label className="field flex-1">
              <span>Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {TASK_STATUSES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field flex-1">
              <span>Priority</span>
              <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                {TASK_PRIORITIES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="form-row">
            <label className="field flex-1">
              <span>Assignee</span>
              <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                <option value="">Unassigned</option>
                {project.members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.user.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field flex-1">
              <span>Due Date</span>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </label>
          </div>

          {project.labels.length > 0 && (
            <div className="field">
              <span>Labels</span>
              <div className="label-picker">
                {project.labels.map((lbl) => {
                  const active = selectedLabels.includes(lbl.id)
                  return (
                    <button
                      key={lbl.id}
                      type="button"
                      className={`label-chip selectable ${active ? 'selected' : ''}`}
                      style={{
                        borderColor: lbl.color,
                        backgroundColor: active ? `${lbl.color}25` : 'transparent',
                        color: lbl.color,
                      }}
                      onClick={() => toggleLabel(lbl.id)}
                    >
                      {lbl.name}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {error && <div className="alert-error">{error}</div>}

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Creating...' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
