import { useState } from 'react'
import { Plus, Search, Tag, Trash2, UserPlus, Users } from 'lucide-react'
import { api } from '../api'
import { COLOR_SWATCHES } from '../constants'
import Avatar from './Avatar'

export default function ProjectTeamLabels({
  project,
  currentUser,
  onReloadProject,
  onEditProject,
  onDeleteProject,
  onAddUser,
  onNotify,
  onConfirm,
}) {
  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('member')
  const [labelName, setLabelName] = useState('')
  const [labelColor, setLabelColor] = useState(COLOR_SWATCHES[0])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const isAdmin = currentUser?.role === 'admin'
  const canManageTeam = isAdmin || project.my_role === 'owner' || project.my_role === 'admin'
  const canManageLabels = project.my_role !== 'viewer'

  async function handleSearchUsers(value) {
    setSearchTerm(value)
    if (!value.trim()) {
      setSearchResults([])
      return
    }
    try {
      const users = await api.searchUsers(value.trim())
      const memberIds = new Set(project.members.map((m) => m.user_id))
      setSearchResults(users.filter((u) => !memberIds.has(u.id)))
    } catch {
      setSearchResults([])
    }
  }

  async function handleAddMember(payload) {
    setError('')
    setBusy(true)
    try {
      await api.addMember(project.id, payload)
      setInviteEmail('')
      setSearchTerm('')
      setSearchResults([])
      await onReloadProject()
      onNotify?.('Member added to project')
    } catch (err) {
      setError(err.message || 'Could not add collaborator')
    } finally {
      setBusy(false)
    }
  }

  async function handleRoleChange(userId, role) {
    setError('')
    try {
      await api.updateMember(project.id, userId, { role })
      await onReloadProject()
      onNotify?.(`Updated member role to ${role}`)
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleRemoveMember(userId, isSelf) {
    const ok = await onConfirm?.({
      title: isSelf ? 'Leave Project' : 'Remove Member',
      message: isSelf
        ? 'Leave this project? You will lose access unless re-invited.'
        : 'Remove this member from the project?',
      confirmLabel: isSelf ? 'Leave Project' : 'Remove',
      danger: true,
    })
    if (!ok) return
    setError('')
    try {
      await api.removeMember(project.id, userId)
      await onReloadProject(isSelf)
      onNotify?.(isSelf ? 'Left project' : 'Member removed', 'info')
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleCreateLabel(e) {
    e.preventDefault()
    if (!labelName.trim()) return
    setError('')
    try {
      await api.createLabel(project.id, { name: labelName.trim(), color: labelColor })
      setLabelName('')
      await onReloadProject()
      onNotify?.('Label created')
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDeleteLabel(labelId) {
    setError('')
    try {
      await api.deleteLabel(project.id, labelId)
      await onReloadProject()
      onNotify?.('Label deleted', 'info')
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="team-labels-grid">
      {error && <div className="alert-error span-all">{error}</div>}

      <section className="panel">
        <div className="panel-header">
          <div className="panel-title-icon">
            <Users size={17} />
            <h2>Project Roles ({project.members.length})</h2>
          </div>
          {isAdmin && (
            <button type="button" className="btn-secondary btn-sm" onClick={onEditProject}>
              Edit Project Details
            </button>
          )}
        </div>

        <p className="muted-sm section-hint">
          Everyone in the company can view and collaborate on this project. Assign explicit
          project admins or read-only viewers below if needed.
        </p>

        {canManageTeam && (
          <div className="invite-box">
            <div className="form-row">
              <div className="search-box flex-2">
                <Search size={14} />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => handleSearchUsers(e.target.value)}
                  placeholder="Search registered users by name or email..."
                />
              </div>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                className="flex-1"
              >
                <option value="member">Member (edit tasks)</option>
                <option value="admin">Admin (manage team)</option>
                <option value="viewer">Viewer (read only)</option>
              </select>
            </div>

            {searchResults.length > 0 && (
              <div className="search-dropdown">
                {searchResults.map((u) => (
                  <div key={u.id} className="search-result-row">
                    <div className="member-info">
                      <Avatar user={u} size={26} />
                      <div>
                        <div className="member-name">{u.name}</div>
                        <div className="muted-sm">{u.email}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => handleAddMember({ user_id: u.id, role: inviteRole })}
                    >
                      <UserPlus size={14} />
                      <span>Add</span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form
              className="inline-add-form"
              onSubmit={(e) => {
                e.preventDefault()
                if (!inviteEmail.trim()) return
                handleAddMember({ email: inviteEmail.trim(), role: inviteRole })
              }}
            >
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="Or add directly by exact email address..."
              />
              <button type="submit" className="btn-secondary btn-sm" disabled={busy}>
                <UserPlus size={14} />
                <span>Invite</span>
              </button>
            </form>

            {onAddUser && currentUser.role === 'admin' && (
              <div className="invite-footer-row">
                <span className="muted-sm">Person not registered yet?</span>
                <button type="button" className="btn-link" onClick={onAddUser}>
                  Create user account
                </button>
              </div>
            )}
          </div>
        )}

        <div className="members-list">
          {project.members.map((m) => {
            const isSelf = m.user_id === currentUser.id
            const memberIsOwner = m.role === 'owner'
            return (
              <div key={m.id} className="member-row">
                <div className="member-info">
                  <Avatar user={m.user} size={32} />
                  <div>
                    <div className="member-name">
                      {m.user.name} {isSelf && <span className="muted-sm">(you)</span>}
                    </div>
                    <div className="muted-sm">{m.user.email}</div>
                  </div>
                </div>
                <div className="member-controls">
                  {memberIsOwner ? (
                    <span className="role-badge owner">Owner</span>
                  ) : canManageTeam ? (
                    <select
                      className="inline-select"
                      value={m.role}
                      onChange={(e) => handleRoleChange(m.user_id, e.target.value)}
                    >
                      <option value="admin">Admin</option>
                      <option value="member">Member</option>
                      <option value="viewer">Viewer</option>
                    </select>
                  ) : (
                    <span className="role-badge">{m.role}</span>
                  )}

                  {!memberIsOwner && (canManageTeam || isSelf) && (
                    <button
                      type="button"
                      className="btn-icon danger xs"
                      onClick={() => handleRemoveMember(m.user_id, isSelf)}
                      title={isSelf ? 'Leave project' : 'Remove member'}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <div className="stack-lg">
        <section className="panel">
          <div className="panel-header">
            <div className="panel-title-icon">
              <Tag size={17} />
              <h2>Labels ({project.labels.length})</h2>
            </div>
          </div>

          {canManageLabels && (
            <form onSubmit={handleCreateLabel} className="label-create-form">
              <div className="inline-add-form">
                <input
                  type="text"
                  maxLength={40}
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                  placeholder="New label (e.g. Bug, Design, Backend)..."
                />
                <button type="submit" className="btn-primary btn-sm">
                  <Plus size={14} />
                  <span>Add Label</span>
                </button>
              </div>
              <div className="swatch-row compact">
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    className={`swatch sm ${labelColor === swatch ? 'selected' : ''}`}
                    style={{ backgroundColor: swatch }}
                    onClick={() => setLabelColor(swatch)}
                  />
                ))}
              </div>
            </form>
          )}

          <div className="labels-list">
            {project.labels.length === 0 ? (
              <p className="muted-sm">No labels yet. Add labels to categorize tasks.</p>
            ) : (
              project.labels.map((lbl) => (
                <div key={lbl.id} className="label-manage-row">
                  <span
                    className="label-chip"
                    style={{
                      borderColor: `${lbl.color}55`,
                      backgroundColor: `${lbl.color}18`,
                      color: lbl.color,
                    }}
                  >
                    {lbl.name}
                  </span>
                  {canManageLabels && (
                    <button
                      type="button"
                      className="btn-icon danger xs"
                      onClick={() => handleDeleteLabel(lbl.id)}
                      title="Delete label"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {isAdmin && (
          <section className="panel danger-panel">
            <h3>Danger Zone</h3>
            <p className="muted-sm">
              Deleting this project permanently removes all tasks, checklists, labels, and
              comments.
            </p>
            <button type="button" className="btn-danger" onClick={onDeleteProject}>
              <Trash2 size={15} />
              <span>Delete Project</span>
            </button>
          </section>
        )}
      </div>
    </div>
  )
}
