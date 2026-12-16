import {
  Bug,
  CheckCircle2,
  FlaskConical,
  MessageSquare,
  Plus,
  RotateCcw,
} from 'lucide-react'
import {
  formatTimestamp,
  getBugSeverityMeta,
  getBugStatusMeta,
} from '../constants'
import Avatar from './Avatar'

export default function BugListTab({
  bugs = [],
  counts = { total: 0, open: 0, resolved: 0, retesting: 0 },
  loading = false,
  actingBugId = null,
  onReportBug,
  onSelectBug,
  onResolveBug,
  onRetestBug,
  onReopenBug,
}) {
  if (loading && bugs.length === 0) {
    return <div className="loading-box">Loading project bugs...</div>
  }

  return (
    <div className="bug-tab-stack">
      <div className="panel bug-summary-bar">
        <div className="panel-header-pills">
          <span className="stat-pill">Total: {counts.total}</span>
          <span className="stat-pill overdue">Open: {counts.open}</span>
          <span className="stat-pill">Retesting: {counts.retesting}</span>
          <span className="stat-pill done">Resolved: {counts.resolved}</span>
        </div>
        <button type="button" className="btn-primary btn-sm" onClick={onReportBug}>
          <Plus size={14} />
          <span>Report Bug</span>
        </button>
      </div>

      {bugs.length === 0 ? (
        <div className="panel">
          <div className="empty-state">
            <Bug size={28} />
            <h3>No bugs reported</h3>
            <p>Anyone on the team can report a bug, add comments, resolve, or retest it.</p>
            <button type="button" className="btn-primary btn-sm" onClick={onReportBug}>
              <Plus size={14} />
              <span>Report First Bug</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="panel">
          <div className="table-wrap">
            <table className="task-table">
              <thead>
                <tr>
                  <th>Bug</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Reported By</th>
                  <th>Comments</th>
                  <th>Updated</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {bugs.map((bug) => {
                  const sev = getBugSeverityMeta(bug.severity)
                  const st = getBugStatusMeta(bug.status)
                  const busy = actingBugId === bug.id
                  return (
                    <tr
                      key={bug.id}
                      className="clickable-row"
                      onClick={() => onSelectBug(bug.id)}
                    >
                      <td>
                        <button
                          type="button"
                          className="table-task-link"
                          onClick={(e) => {
                            e.stopPropagation()
                            onSelectBug(bug.id)
                          }}
                        >
                          <span className="task-key">{bug.bug_key}</span>
                          <span>{bug.title}</span>
                        </button>
                      </td>
                      <td>
                        <span className="priority-pill" style={{ color: sev.color }}>
                          {sev.label}
                        </span>
                      </td>
                      <td>
                        <span className="status-pill" style={{ color: st.color }}>
                          {st.label}
                        </span>
                      </td>
                      <td>
                        <div className="assignee-cell">
                          {bug.reporter && <Avatar user={bug.reporter} size={22} />}
                          <span className="muted-sm">
                            {bug.reporter ? bug.reporter.name : 'Unknown'}
                          </span>
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={(e) => {
                            e.stopPropagation()
                            onSelectBug(bug.id)
                          }}
                          title="View & add comments"
                        >
                          <MessageSquare size={12} />
                          <span>{bug.comment_count || 0}</span>
                        </button>
                      </td>
                      <td className="muted-sm">{formatTimestamp(bug.updated_at)}</td>
                      <td>
                        <div
                          className="bug-row-actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {bug.status === 'open' && (
                            <button
                              type="button"
                              className="btn-secondary btn-sm complete-btn"
                              disabled={busy}
                              onClick={() => onResolveBug(bug)}
                            >
                              <CheckCircle2 size={13} />
                              <span>{busy ? 'Saving...' : 'Resolve'}</span>
                            </button>
                          )}
                          {bug.status === 'resolved' && (
                            <>
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                disabled={busy}
                                onClick={() => onRetestBug(bug)}
                              >
                                <FlaskConical size={13} />
                                <span>Retest</span>
                              </button>
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                disabled={busy}
                                onClick={() => onReopenBug(bug)}
                              >
                                <RotateCcw size={13} />
                                <span>Reopen</span>
                              </button>
                            </>
                          )}
                          {bug.status === 'retesting' && (
                            <>
                              <button
                                type="button"
                                className="btn-secondary btn-sm complete-btn"
                                disabled={busy}
                                onClick={() => onResolveBug(bug)}
                              >
                                <CheckCircle2 size={13} />
                                <span>Resolved</span>
                              </button>
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                disabled={busy}
                                onClick={() => onReopenBug(bug)}
                              >
                                <RotateCcw size={13} />
                                <span>Open Again</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
