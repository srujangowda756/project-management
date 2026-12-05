import { Calendar, CheckSquare, ListTodo, MessageSquare } from 'lucide-react'
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  formatShortDate,
  isDueSoon,
  isOverdue,
} from '../constants'
import Avatar from './Avatar'

export default function TaskListView({
  tasks,
  members,
  canEdit,
  onSelectTask,
  onPatchTask,
}) {
  if (tasks.length === 0) {
    return (
      <div className="panel">
        <div className="empty-state">
          <ListTodo size={28} />
          <h3>No tasks match these filters</h3>
          <p>Create a task or clear active filters to see your project tasks.</p>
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
              <th>Progress</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => {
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
                      {TASK_STATUSES.map((s) => (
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
                        {members.map((m) => (
                          <option key={m.user_id} value={m.user_id}>
                            {m.user.name}
                          </option>
                        ))}
                      </select>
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
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
