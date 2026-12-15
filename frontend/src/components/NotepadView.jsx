import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Pin,
  Plus,
  Save,
  Search,
  StickyNote,
  Trash2,
} from 'lucide-react'
import { api } from '../api'
import { formatTimestamp } from '../constants'
import { useDebouncedValue } from '../useDebouncedValue'

const PAGE_SIZE = 30

export default function NotepadView({ onNotify, onConfirm }) {
  const [notes, setNotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [q, setQ] = useState('')
  const debouncedQ = useDebouncedValue(q, 250)

  const [selectedId, setSelectedId] = useState(null)
  const selectedIdRef = useRef(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [draftContent, setDraftContent] = useState('')
  const [draftPinned, setDraftPinned] = useState(false)
  const [saving, setSaving] = useState(false)
  const [creating, setCreating] = useState(false)
  const [copied, setCopied] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [error, setError] = useState('')

  const activeNote = notes.find((n) => n.id === selectedId) || null
  const isDirty = Boolean(
    activeNote &&
      (draftTitle !== activeNote.title ||
        draftContent !== activeNote.content ||
        draftPinned !== activeNote.is_pinned)
  )

  const fetchNotes = useCallback(
    async (offset = 0, limit = PAGE_SIZE) => {
      return api.listNotes({
        q: debouncedQ.trim() || undefined,
        limit,
        offset,
      })
    },
    [debouncedQ]
  )

  function selectNote(note) {
    if (!note) {
      selectedIdRef.current = null
      setSelectedId(null)
      setDraftTitle('')
      setDraftContent('')
      setDraftPinned(false)
      return
    }
    selectedIdRef.current = note.id
    setSelectedId(note.id)
    setDraftTitle(note.title)
    setDraftContent(note.content)
    setDraftPinned(note.is_pinned)
    setStatusMsg('')
  }

  useEffect(() => {
    let cancelled = false
    fetchNotes(0, PAGE_SIZE)
      .then((list) => {
        if (cancelled) return
        setNotes(list)
        setHasMore(list.length === PAGE_SIZE)
        setError('')
        if (list.length > 0) {
          const match = list.find((n) => n.id === selectedIdRef.current) || list[0]
          selectedIdRef.current = match.id
          setSelectedId(match.id)
          setDraftTitle(match.title)
          setDraftContent(match.content)
          setDraftPinned(match.is_pinned)
        } else {
          selectedIdRef.current = null
          setSelectedId(null)
          setDraftTitle('')
          setDraftContent('')
          setDraftPinned(false)
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load notes')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [fetchNotes])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  useEffect(() => {
    if (!statusMsg) return
    const timer = setTimeout(() => setStatusMsg(''), 2500)
    return () => clearTimeout(timer)
  }, [statusMsg])

  async function handleNewNote() {
    setCreating(true)
    setError('')
    try {
      const created = await api.createNote({
        title: 'Untitled note',
        content: '',
      })
      const [freshNote, list] = await Promise.all([
        api.getNote(created.id),
        fetchNotes(0, Math.min(100, Math.max(PAGE_SIZE, notes.length + 1))),
      ])
      setNotes(list)
      setHasMore(list.length >= PAGE_SIZE)
      selectNote(freshNote)
      onNotify?.('Created note')
    } catch (err) {
      setError(err.message || 'Could not create note')
    } finally {
      setCreating(false)
    }
  }

  const handleSave = useCallback(async () => {
    if (!activeNote) return
    setSaving(true)
    setError('')
    try {
      await api.updateNote(activeNote.id, {
        title: draftTitle.trim() || 'Untitled note',
        content: draftContent,
        is_pinned: draftPinned,
      })
      const [fresh, list] = await Promise.all([
        api.getNote(activeNote.id),
        fetchNotes(0, Math.min(100, Math.max(PAGE_SIZE, notes.length))),
      ])
      setNotes(list)
      setDraftTitle(fresh.title)
      setDraftContent(fresh.content)
      setDraftPinned(fresh.is_pinned)
      setStatusMsg('Saved')
      onNotify?.('Note saved')
    } catch (err) {
      setError(err.message || 'Could not save note')
      onNotify?.(err.message || 'Could not save note', 'error')
    } finally {
      setSaving(false)
    }
  }, [activeNote, draftTitle, draftContent, draftPinned, fetchNotes, notes.length, onNotify])

  async function handleTogglePin() {
    if (!activeNote) return
    const nextPinned = !draftPinned
    setDraftPinned(nextPinned)
    setSaving(true)
    setError('')
    try {
      await api.updateNote(activeNote.id, {
        title: draftTitle.trim() || 'Untitled note',
        content: draftContent,
        is_pinned: nextPinned,
      })
      const [fresh, list] = await Promise.all([
        api.getNote(activeNote.id),
        fetchNotes(0, Math.min(100, Math.max(PAGE_SIZE, notes.length))),
      ])
      setNotes(list)
      setDraftPinned(fresh.is_pinned)
      setStatusMsg(nextPinned ? 'Pinned' : 'Unpinned')
    } catch (err) {
      setDraftPinned(activeNote.is_pinned)
      setError(err.message || 'Could not update pin')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteNote() {
    if (!activeNote) return
    const ok = await onConfirm?.({
      title: 'Delete Note',
      message: `Delete "${activeNote.title}"? This cannot be undone.`,
      confirmLabel: 'Delete Note',
      danger: true,
    })
    if (!ok) return
    setError('')
    try {
      await api.deleteNote(activeNote.id)
      const list = await fetchNotes(0, Math.min(100, Math.max(PAGE_SIZE, notes.length)))
      setNotes(list)
      selectNote(list[0] || null)
      onNotify?.('Note deleted', 'info')
    } catch (err) {
      setError(err.message || 'Could not delete note')
      onNotify?.(err.message || 'Could not delete note', 'error')
    }
  }

  async function handleCopyNote() {
    try {
      await navigator.clipboard.writeText(draftContent)
      setCopied(true)
      onNotify?.('Copied note content', 'info')
    } catch {
      setError('Could not copy note content')
    }
  }

  async function handleLoadMore() {
    setLoadingMore(true)
    try {
      const next = await fetchNotes(notes.length, PAGE_SIZE)
      setNotes((prev) => {
        const seen = new Set(prev.map((n) => n.id))
        return [...prev, ...next.filter((n) => !seen.has(n.id))]
      })
      setHasMore(next.length === PAGE_SIZE)
    } catch (err) {
      setError(err.message || 'Could not load more notes')
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Notepad</h1>
          <p className="muted">
            Store quick notes, meeting takeaways, commands, or snippets in one place.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          disabled={creating}
          onClick={handleNewNote}
        >
          <Plus size={16} />
          <span>{creating ? 'Creating...' : 'New Note'}</span>
        </button>
      </div>

      {error && <div className="alert-error">{error}</div>}

      <div className="notepad-layout">
        <aside className="panel notepad-sidebar">
          <div className="search-box">
            <Search size={14} />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search notes..."
            />
          </div>

          {loading && notes.length === 0 ? (
            <div className="loading-box">Loading notes...</div>
          ) : notes.length === 0 ? (
            <div className="empty-state compact">
              <StickyNote size={24} />
              <p>{q.trim() ? 'No matching notes' : 'No notes yet'}</p>
            </div>
          ) : (
            <div className="notepad-list">
              {notes.map((note) => {
                const preview = (note.content || '').trim().split('\n')[0] || 'Empty note'
                return (
                  <button
                    key={note.id}
                    type="button"
                    className={`notepad-item ${note.id === selectedId ? 'active' : ''}`}
                    onClick={() => selectNote(note)}
                  >
                    <div className="notepad-item-top">
                      <span className="notepad-item-title">{note.title}</span>
                      {note.is_pinned && <Pin size={12} className="pin-icon" />}
                    </div>
                    <div className="notepad-item-preview">{preview}</div>
                    <div className="notepad-item-date">
                      {formatTimestamp(note.updated_at)}
                    </div>
                  </button>
                )
              })}
              {hasMore && (
                <button
                  type="button"
                  className="sidebar-load-more"
                  disabled={loadingMore}
                  onClick={handleLoadMore}
                >
                  {loadingMore ? 'Loading...' : 'Load more notes'}
                </button>
              )}
            </div>
          )}
        </aside>

        <section className="panel notepad-editor-panel">
          {!activeNote ? (
            <div className="empty-state">
              <StickyNote size={32} />
              <h3>Create your first note</h3>
              <p>Keep scratchpad text, commands, checklists, and reference links handy.</p>
              <button
                type="button"
                className="btn-primary"
                disabled={creating}
                onClick={handleNewNote}
              >
                <Plus size={15} />
                <span>New Note</span>
              </button>
            </div>
          ) : (
            <>
              <div className="notepad-editor-header">
                <input
                  type="text"
                  maxLength={200}
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Note title..."
                  className="notepad-title-input"
                />
                <div className="drawer-actions">
                  <button
                    type="button"
                    className={`btn-secondary btn-sm ${draftPinned ? 'pin-active' : ''}`}
                    onClick={handleTogglePin}
                    title={draftPinned ? 'Unpin note' : 'Pin note'}
                  >
                    <Pin size={14} />
                    <span>{draftPinned ? 'Pinned' : 'Pin'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={handleCopyNote}
                    title="Copy note content"
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    disabled={saving || !isDirty}
                    onClick={handleSave}
                  >
                    <Save size={14} />
                    <span>{saving ? 'Saving...' : 'Save'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-icon danger xs"
                    onClick={handleDeleteNote}
                    title="Delete note"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              <textarea
                className="notepad-textarea"
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                    e.preventDefault()
                    if (isDirty && !saving) handleSave()
                  }
                }}
                placeholder="Write notes, commands, links, or ideas here... (Ctrl+S to save)"
              />

              <div className="notepad-editor-footer">
                <span className="muted-sm">
                  {draftContent.length} chars ·{' '}
                  {draftContent ? draftContent.split('\n').length : 1} lines
                </span>
                <span className="muted-sm">
                  {statusMsg
                    ? statusMsg
                    : isDirty
                      ? 'Unsaved changes (Ctrl+S)'
                      : `Updated ${formatTimestamp(activeNote.updated_at)}`}
                </span>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
