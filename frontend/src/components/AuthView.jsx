import { useState } from 'react'
import { ArrowRight, CheckCircle2, FolderKanban } from 'lucide-react'
import { api } from '../api'

export default function AuthView({ onAuthSuccess }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const loginRes = await api.login({ email: email.trim(), password })
      onAuthSuccess(loginRes.access_token)
    } catch (err) {
      setError(err.message || 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-hero">
        <div className="brand-badge">
          <FolderKanban size={22} />
          <span>ProjectFlow</span>
        </div>
        <h1>Plan, track, and ship your personal &amp; team projects.</h1>
        <p className="auth-lead">
          Organize work across Kanban boards and structured lists, set priorities and due
          dates, track checklists, and collaborate with teammates in one workspace.
        </p>
        <ul className="auth-highlights">
          <li>
            <CheckCircle2 size={16} />
            <span>Personal projects &amp; shared team workspaces with role permissions</span>
          </li>
          <li>
            <CheckCircle2 size={16} />
            <span>Drag-and-drop Kanban boards + filterable task lists</span>
          </li>
          <li>
            <CheckCircle2 size={16} />
            <span>Priorities, color labels, due date alerts, checklists &amp; comments</span>
          </li>
        </ul>
      </div>

      <div className="auth-card">
        <div className="auth-card-header">
          <h2>Sign In</h2>
          <p className="muted-sm">Enter your workspace credentials to continue.</p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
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
            <span>Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
            />
          </label>

          {error && <div className="alert-error">{error}</div>}

          <button type="submit" className="btn-primary btn-full" disabled={loading}>
            <span>{loading ? 'Signing in...' : 'Sign In'}</span>
            <ArrowRight size={16} />
          </button>

          <p className="muted-sm auth-note">
            Accounts are provisioned by an administrator.
          </p>
        </form>
      </div>
    </div>
  )
}
