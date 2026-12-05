import { useState } from 'react'
import { FolderKanban, ArrowRight, CheckCircle2 } from 'lucide-react'
import { api } from '../api'

export default function AuthView({ onAuthSuccess }) {
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      if (mode === 'register') {
        await api.register({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
        })
      }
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
        <div className="auth-tabs">
          <button
            type="button"
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setMode('login')
              setError('')
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={mode === 'register' ? 'active' : ''}
            onClick={() => {
              setMode('register')
              setError('')
            }}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === 'register' && (
            <>
              <label className="field">
                <span>Full Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                />
              </label>
              <label className="field">
                <span>Phone Number</span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+15551234567"
                />
              </label>
            </>
          )}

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
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter password'}
            />
          </label>

          {error && <div className="alert-error">{error}</div>}

          <button type="submit" className="btn-primary btn-full" disabled={loading}>
            <span>{loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}</span>
            <ArrowRight size={16} />
          </button>
        </form>
      </div>
    </div>
  )
}
