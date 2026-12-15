import { useState } from 'react'
import { ArrowRight, CheckCircle2, Layers } from 'lucide-react'
import { api } from '../api'
import { handleTiltLeave, handleTiltMove } from '../constants'
import Cube3D from './Cube3D'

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
          <Cube3D size={15} variant="brand" />
          <span>ProjectFlow</span>
        </div>
        <h1>Plan, track, and ship your company projects.</h1>
        <p className="auth-lead">
          Organize company work with project overviews, resource links, and filterable task
          lists, track checklists and notes, and collaborate with your team in one workspace.
        </p>
        <ul className="auth-highlights">
          <li>
            <CheckCircle2 size={16} />
            <span>Shared company workspace — everyone sees all projects</span>
          </li>
          <li>
            <CheckCircle2 size={16} />
            <span>Project overviews, copyable resource links, and per-project tasks</span>
          </li>
          <li>
            <CheckCircle2 size={16} />
            <span>Priorities, due date alerts, checklists, comments &amp; personal notepad</span>
          </li>
        </ul>

        <div
          className="auth-3d-stage"
          onMouseMove={(e) => handleTiltMove(e, 7)}
          onMouseLeave={handleTiltLeave}
          aria-hidden="true"
        >
          <div className="auth-3d-board">
            <div className="auth-3d-glow" />
            <div className="auth-3d-panel">
              <div className="auth-3d-panel-head">
                <span className="auth-3d-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="auth-3d-workspace-label">
                  <Layers size={12} />
                  <span>Workspace Preview</span>
                </span>
              </div>
              <div className="auth-3d-columns">
                <span className="auth-3d-col-pill">To Do · 4</span>
                <span className="auth-3d-col-pill active">In Progress · 2</span>
                <span className="auth-3d-col-pill">Review · 1</span>
              </div>
            </div>

            <div className="auth-3d-card card-primary">
              <div className="auth-3d-card-top">
                <span className="task-key">PF-24</span>
                <span className="auth-3d-priority">High</span>
              </div>
              <div className="auth-3d-card-title">Launch Q4 Product Roadmap</div>
              <div className="auth-3d-progress">
                <div className="auth-3d-progress-fill" />
              </div>
              <div className="auth-3d-card-foot">
                <span className="auth-3d-avatars">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="muted-sm">68% done</span>
              </div>
            </div>

            <div className="auth-3d-card card-secondary">
              <CheckCircle2 size={15} />
              <div>
                <div className="auth-3d-mini-title">Sprint Checklist</div>
                <div className="muted-sm">3 / 3 verified</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="auth-card auth-card-3d">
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

          <button type="submit" className="btn-primary btn-full btn-3d" disabled={loading}>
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
