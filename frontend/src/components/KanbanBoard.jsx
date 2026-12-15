import { useState } from 'react'
import { Calendar, CheckCircle2, CheckSquare, MessageSquare, Plus } from 'lucide-react'
import {
  TASK_STATUSES,
  formatShortDate,
  formatTimestamp,
  getPriorityMeta,
  isDueSoon,
  isOverdue,
} from '../constants'
import Avatar from './Avatar'

export default function KanbanBoard({
  tasks,
  canEdit,
  canCreateTask = false,
  isAdmin = false,
  onSelectTask,
  onMoveTask,
  onQuickCreate,
  onCompleteTask,
}) {
  const [draggedTaskId, setDraggedTaskId] = useState(null)
  const [dragOverCol, setDragOverCol] = useState(null)
  const [addingCol, setAddingCol] = useState(null)
  const [quickTitle, setQuickTitle] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [completingIds, setCompletingIds] = useState([])

  const columns = isAdmin
    ? TASK_STATUSES
    : TASK_STATUSES.filter((col) => col.id !== 'done')

  async function handleQuickSubmit(e, statusId) {
    e.preventDefault()
    if (!quickTitle.trim() || submitting) return
    setSubmitting(true)
    try {
      await onQuickCreate({ title: quickTitle.trim(), status: statusId })
      setQuickTitle('')
      setAddingCol(null)
    } finally {
      setSubmitting(false)
    }
  }

  function handleDrop(statusId, columnCount) {
    if (!canEdit || !draggedTaskId) return
    const dragged = tasks.find((t) => t.id === draggedTaskId)
    setDragOverCol(null)
    setDraggedTaskId(null)
    if (!dragged) return
    onMoveTask(dragged.id, statusId, columnCount)
  }

  async function handleCardComplete(e, taskId) {
    e.stopPropagation()
    if (!onCompleteTask || completingIds.includes(taskId)) return
    setCompletingIds((prev) => [...prev, taskId])
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 260))
      await onCompleteTask(taskId)
    } finally {
      setCompletingIds((prev) => prev.filter((id) => id !== taskId))
    }
  }

  return (
    <div className={`kanban-board ${isAdmin ? 'cols-5' : 'cols-4'}`}>
      {columns.map((col) => {
        const colTasks = tasks.filter((t) => t.status === col.id)
        const isOver = dragOverCol === col.id

        return (
          <div
            key={col.id}
            className={`kanban-column ${isOver ? 'drag-over' : ''}`}
            onDragOver={(e) => {
              if (!canEdit) return
              e.preventDefault()
              setDragOverCol(col.id)
            }}
            onDragLeave={() => setDragOverCol((prev) => (prev === col.id ? null : prev))}
            onDrop={(e) => {
              e.preventDefault()
              handleDrop(col.id, colTasks.length)
            }}
          >
            <div className="kanban-col-header">
              <div className="kanban-col-title">
                <span className="col-dot" style={{ backgroundColor: col.color }} />
                <span>{col.label}</span>
                <span className="col-count">{colTasks.length}</span>
              </div>
              {canCreateTask && canEdit && (
                <button
                  type="button"
                  className="btn-icon xs"
                  title={`Add task to ${col.label}`}
                  onClick={() => {
                    setAddingCol(col.id)
                    setQuickTitle('')
                  }}
                >
                  <Plus size={15} />
                </button>
              )}
            </div>

            <div className="kanban-col-cards">
              {colTasks.map((task) => {
                const pri = getPriorityMeta(task.priority)
                const done = task.status === 'done'
                const completing = completingIds.includes(task.id)
                const overdue = isOverdue(task.due_date, task.status)
                const soon = isDueSoon(task.due_date, task.status)
                return (
                  <div
                    key={task.id}
                    draggable={canEdit}
                    onDragStart={() => setDraggedTaskId(task.id)}
                    onDragEnd={() => {
                      setDraggedTaskId(null)
                      setDragOverCol(null)
                    }}
                    className={`task-card ${draggedTaskId === task.id ? 'dragging' : ''} ${
                      completing ? 'completing' : ''
                    }`}
                    onClick={() => onSelectTask(task.id)}
                  >
                    <div className="task-card-top">
                      <span className="task-key">{task.task_key}</span>
                      <div className="task-card-top-right">
                        <span
                          className="priority-tag"
                          style={{
                            color: pri.color,
                            backgroundColor: `${pri.color}1a`,
                          }}
                        >
                          {pri.label}
                        </span>
                        {canEdit && !done && onCompleteTask && (
                          <button
                            type="button"
                            className={`complete-card-btn ${completing ? 'is-completing' : ''}`}
                            title="Complete task"
                            disabled={completing}
                            onClick={(e) => handleCardComplete(e, task.id)}
                          >
                            <CheckCircle2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="task-card-title">{task.title}</div>

                    {task.labels.length > 0 && (
                      <div className="task-card-labels">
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
                    )}

                    <div className="task-card-footer">
                      <div className="task-card-meta">
                        {done && task.completed_at ? (
                          <span className="completed-chip">
                            <CheckCircle2 size={11} />
                            <span>{formatTimestamp(task.completed_at)}</span>
                          </span>
                        ) : (
                          task.due_date && (
                            <span
                              className={`due-chip ${
                                overdue ? 'overdue' : soon ? 'due-soon' : ''
                              }`}
                            >
                              <Calendar size={11} />
                              <span>{formatShortDate(task.due_date)}</span>
                            </span>
                          )
                        )}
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
                      {task.assignee && <Avatar user={task.assignee} size={22} />}
                    </div>
                  </div>
                )
              })}

              {canCreateTask && canEdit && addingCol === col.id && (
                <form
                  onSubmit={(e) => handleQuickSubmit(e, col.id)}
                  className="quick-add-card"
                >
                  <input
                    type="text"
                    autoFocus
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="Task title..."
                  />
                  <div className="quick-add-actions">
                    <button type="submit" className="btn-primary btn-sm" disabled={submitting}>
                      Add
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => setAddingCol(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
