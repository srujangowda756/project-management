import { useState } from 'react'
import { UserPlus, X } from 'lucide-react'
import { api } from '../api'

export default function AddUserModal({ onClose, onCreated }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('user')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [createdUser, setCreatedUser] = useState(null)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setCreatedUser(null)
    setSaving(true)
    try {
      const user = await api.adminAddUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      })
      setCreatedUser(user)
      setName('')
      setEmail('')
      setPassword('')
      setRole('user')
      onCreated?.(user)
    } catch (err) {
      setError(err.message || 'Could not add user')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Add New User</h2>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <p className="muted-sm no-margin">
            Create a workspace account so the user can sign in and collaborate on projects.
          </p>

          <label className="field">
            <span>Full Name</span>
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Alex Rivera"
              autoFocus
            />
          </label>

          <label className="field">
            <span>Email Address</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@example.com"
            />
          </label>

          <label className="field">
            <span>Initial Password</span>
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
          </label>

          <label className="field">
            <span>Role</span>
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="user">User (team member)</option>
              <option value="moderator">Moderator</option>
              <option value="admin">Admin (manage users &amp; assign tasks)</option>
            </select>
          </label>

          {error && <div className="alert-error">{error}</div>}
          {createdUser && (
            <div className="alert-success">
              User account created for <strong>{createdUser.email}</strong>.
            </div>
          )}

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Close
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              <UserPlus size={15} />
              <span>{saving ? 'Adding...' : 'Add User'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
