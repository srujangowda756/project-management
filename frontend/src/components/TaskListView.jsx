import { Calendar, CheckCircle2, CheckSquare, ListTodo, MessageSquare } from 'lucide-react'
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  formatShortDate,
  formatTimestamp,
  isDueSoon,
  isOverdue,
} from '../constants'
import Avatar from './Avatar'

export default function TaskListView({
  tasks,
  users = [],
  canEdit,
  canAssign = false,
  isAdmin = false,
  onSelectTask,
  onPatchTask,
  onCompleteTask,
}) {
  const statusOptions = isAdmin
    ? TASK_STATUSES
    : TASK_STATUSES.filter((s) => s.id !== 'done')

  if (tasks.length === 0) {
    return (
      <div className="panel">
        <div className="empty-state">
          <ListTodo size={28} />
          <h3>No tasks match these filters</h3>
          <p>Clear active filters or wait for an admin to assign tasks.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="panel">
      <div className="table-wrap">
        <table className="task-table">
          <thead>
            <tr>
              <th>Task</th>
              <th>Status</th>
              <th>Priority</th>
              <th>Labels</th>
              <th>Assignee</th>
              <th>Due Date</th>
              {isAdmin && <th>Completed Date</th>}
              <th>Progress</th>
              {canEdit && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => {
              const done = task.status === 'done'
              const overdue = isOverdue(task.due_date, task.status)
              const soon = isDueSoon(task.due_date, task.status)
              return (
                <tr key={task.id}>
                  <td>
                    <button
                      type="button"
                      className="table-task-link"
                      onClick={() => onSelectTask(task.id)}
                    >
                      <span className="task-key">{task.task_key}</span>
                      <span>{task.title}</span>
                    </button>
                  </td>
                  <td>
                    <select
                      className="inline-select"
                      disabled={!canEdit}
                      value={task.status}
                      onChange={(e) => onPatchTask(task.id, { status: e.target.value })}
                    >
                      {statusOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className="inline-select"
                      disabled={!canEdit}
                      value={task.priority}
                      onChange={(e) => onPatchTask(task.id, { priority: e.target.value })}
                    >
                      {TASK_PRIORITIES.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <div className="table-labels">
                      {task.labels.map((lbl) => (
                        <span
                          key={lbl.id}
                          className="label-chip"
                          style={{
                            borderColor: `${lbl.color}55`,
                            backgroundColor: `${lbl.color}18`,
                            color: lbl.color,
                          }}
                        >
                          {lbl.name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <div className="assignee-cell">
                      {task.assignee && <Avatar user={task.assignee} size={22} />}
                      {canAssign ? (
                        <select
                          className="inline-select"
                          disabled={!canEdit}
                          value={task.assignee_id || ''}
                          onChange={(e) =>
                            onPatchTask(task.id, {
                              assignee_id: e.target.value ? e.target.value : null,
                            })
                          }
                        >
                          <option value="">Unassigned</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="muted-sm">
                          {task.assignee ? task.assignee.name : 'Unassigned'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    {task.due_date ? (
                      <span
                        className={`due-chip ${
                          overdue ? 'overdue' : soon ? 'due-soon' : ''
                        }`}
                      >
                        <Calendar size={12} />
                        <span>{formatShortDate(task.due_date)}</span>
                      </span>
                    ) : (
                      <span className="muted-sm">—</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td>
                      {done && task.completed_at ? (
                        <span className="completed-chip">
                          {formatTimestamp(task.completed_at)}
                        </span>
                      ) : (
                        <span className="muted-sm">—</span>
                      )}
                    </td>
                  )}
                  <td>
                    <div className="table-progress">
                      {task.checklist_total > 0 && (
                        <span className="meta-count">
                          <CheckSquare size={12} />
                          <span>
                            {task.checklist_done}/{task.checklist_total}
                          </span>
                        </span>
                      )}
                      {task.comment_count > 0 && (
                        <span className="meta-count">
                          <MessageSquare size={12} />
                          <span>{task.comment_count}</span>
                        </span>
                      )}
                    </div>
                  </td>
                  {canEdit && (
                    <td>
                      {!done && onCompleteTask ? (
                        <button
                          type="button"
                          className="btn-secondary btn-sm complete-btn"
                          onClick={() => onCompleteTask(task.id)}
                        >
                          <CheckCircle2 size={13} />
                          <span>Complete</span>
                        </button>
                      ) : (
                        <span className="muted-sm">Done</span>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
