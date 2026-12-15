import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ListTodo,
} from "lucide-react";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  formatShortDate,
} from "../constants";

export default function ProjectOverviewTab({
  overview,
  loading,
  isAdmin,
}) {
  if (loading && !overview) {
    return <div className="loading-box">Loading project overview...</div>;
  }

  if (!overview) {
    return null;
  }

  const {
    project,
    tasks_by_status,
    tasks_by_priority,
  } = overview;

  const total = project.task_count;
  const done = project.completed_task_count;
  const open = Math.max(0, total - done);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const inProgressCount = tasks_by_status.in_progress || 0;

  const statusList = isAdmin
    ? TASK_STATUSES
    : TASK_STATUSES.filter((s) => s.id !== "done");

  return (
    <div className="project-overview-stack">
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-icon kpi-indigo">
            <ListTodo size={18} />
          </div>
          <div>
            <div className="kpi-value">{open}</div>
            <div className="kpi-label">Open Tasks</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-amber">
            <Clock size={18} />
          </div>
          <div>
            <div className="kpi-value">{inProgressCount}</div>
            <div className="kpi-label">In Progress</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-red">
            <AlertTriangle size={18} />
          </div>
          <div>
            <div className="kpi-value">{project.overdue_task_count}</div>
            <div className="kpi-label">Overdue</div>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-icon kpi-green">
            <CheckCircle2 size={18} />
          </div>
          <div>
            <div className="kpi-value">{pct}%</div>
            <div className="kpi-label">
              {done}/{total} Completed
            </div>
          </div>
        </div>
      </div>

      <div className="overview-grid">
        <div className="stack-lg">
          <section className="panel">
            <div className="panel-header">
              <h2>Status Breakdown</h2>
              {project.due_date && (
                <span className="due-chip">
                  <Calendar size={11} />
                  <span>Target {formatShortDate(project.due_date)}</span>
                </span>
              )}
            </div>
            <div className="breakdown-list">
              {statusList.map((st) => {
                const count = tasks_by_status[st.id] || 0;
                const barPct =
                  total > 0 ? Math.round((count / total) * 100) : 0;
                return (
                  <div key={st.id} className="breakdown-row">
                    <div className="breakdown-label">
                      <span
                        className="col-dot"
                        style={{ backgroundColor: st.color }}
                      />
                      <span>{st.label}</span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${barPct}%`,
                          backgroundColor: st.color,
                        }}
                      />
                    </div>
                    <span className="breakdown-count">{count}</span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2>Priority Breakdown</h2>
            </div>
            <div className="breakdown-list">
              {TASK_PRIORITIES.map((pri) => {
                const count = tasks_by_priority[pri.id] || 0;
                const barPct =
                  total > 0 ? Math.round((count / total) * 100) : 0;
                return (
                  <div key={pri.id} className="breakdown-row">
                    <div className="breakdown-label">
                      <span
                        className="col-dot"
                        style={{ backgroundColor: pri.color }}
                      />
                      <span>{pri.label}</span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${barPct}%`,
                          backgroundColor: pri.color,
                        }}
                      />
                    </div>
                    <span className="breakdown-count">{count}</span>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
