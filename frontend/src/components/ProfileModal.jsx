import { useState } from 'react'
import { Upload, X } from 'lucide-react'
import { api } from '../api'
import Avatar from './Avatar'

export default function ProfileModal({ user, onClose, onUpdated }) {
  const [name, setName] = useState(user.name || '')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  async function handleSave(e) {
    e.preventDefault()
    setError('')
    setSuccess('')
    setSaving(true)
    try {
      const updated = await api.updateMe({ name: name.trim() })
      onUpdated(updated)
      setSuccess('Profile updated')
    } catch (err) {
      setError(err.message || 'Failed to update profile')
    } finally {
      setSaving(false)
    }
  }

  async function handlePhotoChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    setSuccess('')
    setUploading(true)
    try {
      const updated = await api.uploadPhoto(file)
      onUpdated(updated)
      setSuccess('Profile photo updated')
    } catch (err) {
      setError(err.message || 'Photo upload failed')
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Your Profile</h2>
          <button type="button" className="btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="profile-header-row">
            <Avatar user={user} size={56} />
            <div>
              <div className="profile-email">{user.email}</div>
              <label className="btn-secondary btn-sm upload-btn">
                <Upload size={14} />
                <span>{uploading ? 'Uploading...' : 'Change Photo'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoChange}
                  disabled={uploading}
                  hidden
                />
              </label>
            </div>
          </div>

          <form onSubmit={handleSave} className="stack-md">
            <label className="field">
              <span>Display Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            {error && <div className="alert-error">{error}</div>}
            {success && <div className="alert-success">{success}</div>}

            <div className="modal-footer">
              <button type="button" className="btn-secondary" onClick={onClose}>
                Close
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Name'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
