'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

interface Document {
  id: string
  name: string
  created_at: string
  size_bytes?: number | null
  word_count?: number
  chunk_count?: number
  summary?: string
}

const PAGE_SIZE = 8
const formatSize = (bytes?: number | null) => {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return 'Size unavailable'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export default function DocumentSidebar({
  sidebarOpen, documents, documentsError, selectedDocIds, uploading, uploadProgress, isGuest,
  sessionReady, sessionError, sessionErrorMessage,
  onClose, onUpload, onTrySample, onRetrySession, onRetryDocuments, onClearAll, onToggleDocSelection, onDeleteDocument, onRenameDocument,
}: {
  sidebarOpen: boolean
  documents: Document[]
  documentsError: boolean
  selectedDocIds: string[]
  uploading: boolean
  uploadProgress: string
  isGuest: boolean
  sessionReady: boolean
  sessionError: boolean
  sessionErrorMessage: string
  onClose: () => void
  onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void
  onTrySample: () => void
  onRetrySession: () => void
  onRetryDocuments: () => void
  onClearAll: () => Promise<boolean>
  onToggleDocSelection: (id: string) => void
  onDeleteDocument: (id: string) => Promise<boolean>
  onRenameDocument: (id: string, name: string) => Promise<boolean>
}) {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [deleting, setDeleting] = useState<Document | null>(null)
  const [clearOpen, setClearOpen] = useState(false)
  const [renaming, setRenaming] = useState<Document | null>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const busyRef = useRef(false)
  const dialogOpen = Boolean(deleting || clearOpen || renaming)
  const uploadDisabled = uploading || !sessionReady

  const filtered = useMemo(() => {
    const term = query.trim().toLocaleLowerCase()
    return term ? documents.filter(doc => `${doc.name} ${doc.summary ?? ''}`.toLocaleLowerCase().includes(term)) : documents
  }, [documents, query])
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount - 1)
  const visible = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
  const getFileIcon = (name: string) => /\.md$/i.test(name) ? '📝' : '📄'
  const dateLabel = (iso: string, addDays = 0) => {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return null
    date.setDate(date.getDate() + addDays)
    return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
  }

  useEffect(() => {
    busyRef.current = busy
  }, [busy])

  useEffect(() => {
    if (!dialogOpen) return
    const root = dialogRef.current
    if (!root) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const getFocusable = () => Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)'))
    getFocusable()[0]?.focus()

    const handleDialogKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        if (busyRef.current) return
        setDeleting(null)
        setClearOpen(false)
        setRenaming(null)
        return
      }
      if (event.key !== 'Tab') return
      const focusable = getFocusable()
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleDialogKeys)
    return () => {
      window.removeEventListener('keydown', handleDialogKeys)
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [dialogOpen])

  const confirmDelete = async () => {
    if (!deleting) return
    setBusy(true)
    try { if (await onDeleteDocument(deleting.id)) setDeleting(null) } finally { setBusy(false) }
  }
  const confirmClear = async () => {
    setBusy(true)
    try { if (await onClearAll()) setClearOpen(false) } finally { setBusy(false) }
  }
  const saveRename = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!renaming || !nameDraft.trim()) return
    setBusy(true)
    try { if (await onRenameDocument(renaming.id, nameDraft.trim())) setRenaming(null) } finally { setBusy(false) }
  }

  const confirmDialog = (title: string, body: string, action: () => void, actionLabel: string, close: () => void) => (
      <div ref={dialogRef} className="fixed inset-0 z-[80] grid place-items-center bg-black/70 p-4">
      <section role="alertdialog" aria-modal="true" aria-labelledby="document-dialog-title" aria-describedby="document-dialog-description" className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#111923] p-5 shadow-2xl">
        <h2 id="document-dialog-title" className="text-base font-semibold text-white">{title}</h2>
        <p id="document-dialog-description" className="mt-2 text-sm text-slate-400">{body}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={close} disabled={busy} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">Cancel</button>
          <button type="button" onClick={action} disabled={busy} className="rounded-lg border border-red-500/30 bg-red-500/15 px-3 py-2 text-xs font-semibold text-red-300">{busy ? 'Working…' : actionLabel}</button>
        </div>
      </section>
    </div>
  )

  return (
    <>
      {sidebarOpen && <div className="fixed inset-0 bg-black/60 z-20 md:hidden" onClick={onClose} />}
      <aside className={`fixed md:relative z-30 md:z-auto w-72 h-full app-sidebar glass-card border-r border-slate-800/40 flex flex-col transition-transform duration-300 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
        <div className="p-5 border-b border-slate-800/40">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="app-brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M6 5.5h8.5L18 9v9.5H6z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="M14 5.5V9h4M9 12h6M9 15h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></span>
              <span className="text-sm font-semibold tracking-tight text-white">AskMyDocs</span>
            </div>
            <button type="button" onClick={onClose} aria-label="Close documents sidebar" className="md:hidden text-slate-500 hover:text-white text-lg leading-none">✕</button>
          </div>
          <p className="brand-caption text-[11px] text-slate-500 mt-1 tracking-wider">Your documents, with receipts.</p>
          <span className="inline-block mt-2 text-[11px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full tracking-wider">Hybrid Search</span>
        </div>

        <div className="p-4 border-b border-slate-800/40">
          <label aria-disabled={uploadDisabled} className={`upload-button w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold tracking-wider uppercase transition-all cursor-pointer border ${uploadDisabled ? 'bg-slate-800 border-slate-700 text-slate-500 cursor-not-allowed' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20'}`}>
            {uploading ? <div className="flex flex-col items-center gap-1 py-0.5"><div className="flex items-center gap-2"><span aria-hidden="true" className="w-3 h-3 border border-slate-500 border-t-transparent rounded-full animate-spin" /><span>Processing...</span></div>{uploadProgress && <span role="status" aria-live="polite" aria-atomic="true" className="text-[11px] text-slate-300 tracking-wider normal-case">{uploadProgress}</span>}</div> : sessionReady ? <><span className="text-base leading-none" aria-hidden="true">+</span>Upload Document</> : 'Preparing workspace…'}
            <input type="file" className="sr-only" accept=".txt,.pdf,.md" disabled={uploadDisabled} onChange={onUpload} aria-label="Upload a PDF, text, or Markdown document" />
          </label>
          {!uploading && <p className="text-[11px] text-slate-500 text-center mt-2 tracking-wider">TXT · PDF · MD · Max 5MB</p>}
          {sessionError && !sessionReady && <div role="alert" className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-center"><p className="text-[11px] text-amber-200/90">Couldn’t start your private workspace.</p>{sessionErrorMessage && <p className="mt-1 text-[10px] leading-relaxed text-amber-100/70">{sessionErrorMessage}</p>}<button type="button" onClick={onRetrySession} className="mt-1 text-[11px] font-semibold text-emerald-300 hover:text-emerald-200">Retry setup</button></div>}
          {!uploading && documents.length === 0 && <button type="button" onClick={sessionReady ? onTrySample : onRetrySession} disabled={!sessionReady && !sessionError} className="w-full mt-3 py-2 px-4 rounded-lg text-xs font-semibold tracking-wider uppercase border border-slate-700 text-slate-300 hover:text-emerald-400 hover:border-emerald-500/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">{sessionReady ? 'Try the sample' : sessionError ? 'Retry workspace setup' : 'Preparing workspace…'}</button>}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="doc-list-heading text-[11px] font-semibold text-slate-400 uppercase tracking-widest">Documents ({documents.length})</p>
            {isGuest && documents.length > 0 && <button type="button" onClick={() => setClearOpen(true)} className="text-[11px] uppercase tracking-wider text-slate-400 hover:text-red-400 transition-colors">Clear workspace</button>}
          </div>
          {isGuest && <p className="mb-3 rounded-lg border border-amber-500/15 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-200/80">Guest data automatically expires 14 days after upload. Each file shows its expiry date.</p>}
          {documents.length > 0 && <label className="block mb-3"><span className="sr-only">Search documents</span><input type="search" value={query} onChange={event => { setQuery(event.target.value); setPage(0) }} placeholder="Filter documents…" className="w-full rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:border-emerald-500/40 focus:outline-none" /></label>}
          {documentsError && <div role="alert" className="mb-3 rounded-lg border border-red-500/20 bg-red-500/5 px-3 py-3 text-xs text-red-200"><p>Couldn’t load your documents.</p><button type="button" onClick={onRetryDocuments} className="mt-2 rounded border border-red-400/30 px-2 py-1 text-red-100 hover:bg-red-500/10">Try again</button></div>}
          {documents.length === 0 && !documentsError && <div className="text-center py-8"><p className="text-xs text-slate-400">No documents yet.</p><p className="text-xs text-slate-500 mt-1">Upload a .txt, .md or .pdf to begin.</p></div>}
          {documents.length > 0 && filtered.length === 0 && <p className="py-6 text-center text-xs text-slate-500">No documents match that filter.</p>}
          <div className="space-y-2">
            {visible.map(doc => {
              const selected = selectedDocIds.includes(doc.id)
              return <article key={doc.id} className={`app-doc-card rounded-lg border transition-all group ${selected ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-slate-900/40 border-slate-800/40 hover:border-slate-700/60'}`}>
                <div className="flex items-start gap-2 p-3">
                  <button type="button" aria-pressed={selected} onClick={() => onToggleDocSelection(doc.id)} className="flex flex-1 min-w-0 gap-2.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 rounded">
                    <span aria-hidden="true" className={`mt-0.5 w-3.5 h-3.5 rounded border flex-shrink-0 flex items-center justify-center ${selected ? 'bg-emerald-500 border-emerald-500' : 'border-slate-600'}`}>{selected && <svg className="w-2 h-2 text-black" viewBox="0 0 12 12"><path d="M10 3L5 8.5 2 5.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/></svg>}</span>
                    <span className="flex flex-col min-w-0"><span className="text-xs text-slate-300 break-words group-hover:text-white">{getFileIcon(doc.name)} {doc.name}</span>
                      <span className="text-[10px] text-slate-400 mt-1">Uploaded {dateLabel(doc.created_at) ?? 'date unavailable'} · {formatSize(doc.size_bytes)}</span>
                      {doc.word_count && doc.chunk_count ? <span className="text-[11px] text-slate-400 mt-0.5">{doc.word_count.toLocaleString()} words · {doc.chunk_count} chunks</span> : doc.chunk_count !== undefined ? <span className="text-[11px] text-slate-400 mt-0.5">{doc.chunk_count} chunks indexed</span> : null}
                      {isGuest && dateLabel(doc.created_at, 14) && <span className="text-[10px] text-amber-200 mt-0.5">Expires {dateLabel(doc.created_at, 14)}</span>}
                      {doc.summary && <span className="text-[11px] text-slate-500 mt-1 leading-relaxed line-clamp-2">{doc.summary}</span>}
                    </span>
                  </button>
                  <div className="flex flex-col gap-1"><button type="button" onClick={() => { setRenaming(doc); setNameDraft(doc.name) }} aria-label={`Rename ${doc.name}`} className="rounded px-1.5 py-1 text-[10px] text-slate-500 hover:text-emerald-300">Rename</button><button type="button" onClick={() => setDeleting(doc)} aria-label={`Delete ${doc.name}`} className="rounded px-1.5 py-1 text-[10px] text-slate-500 hover:text-red-300">Delete</button></div>
                </div>
              </article>
            })}
          </div>
          {pageCount > 1 && <nav aria-label="Document pages" className="flex items-center justify-between mt-4 text-[11px]"><button type="button" disabled={currentPage === 0} onClick={() => setPage(value => Math.max(0, value - 1))} className="rounded border border-slate-700 px-2 py-1 text-slate-300 disabled:opacity-40">Previous</button><span aria-live="polite" className="text-slate-500">Page {currentPage + 1} of {pageCount}</span><button type="button" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(value => Math.min(pageCount - 1, value + 1))} className="rounded border border-slate-700 px-2 py-1 text-slate-300 disabled:opacity-40">Next</button></nav>}
        </div>
        <div className="p-4 border-t border-slate-800/40"><p className="text-[11px] text-slate-400 text-center">{selectedDocIds.length} of {documents.length} selected</p></div>
      </aside>

      {deleting && confirmDialog('Delete document?', `“${deleting.name}” and its indexed chunks will be permanently removed.`, () => void confirmDelete(), 'Delete document', () => setDeleting(null))}
      {clearOpen && confirmDialog('Clear guest workspace?', `This permanently removes all ${documents.length} documents, indexed chunks, and feedback in this guest workspace. This cannot be undone.`, () => void confirmClear(), 'Clear workspace', () => setClearOpen(false))}
      {renaming && <div ref={dialogRef} className="fixed inset-0 z-[80] grid place-items-center bg-black/70 p-4"><form onSubmit={saveRename} role="dialog" aria-modal="true" aria-labelledby="rename-title" className="w-full max-w-sm rounded-2xl border border-slate-700 bg-[#111923] p-5 shadow-2xl"><h2 id="rename-title" className="text-base font-semibold text-white">Rename document</h2><label htmlFor="document-rename" className="mt-3 block text-xs text-slate-400">Document name</label><input id="document-rename" autoFocus maxLength={160} required value={nameDraft} onChange={event => setNameDraft(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500/50 focus:outline-none"/><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setRenaming(null)} disabled={busy} className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300">Cancel</button><button type="submit" disabled={busy || !nameDraft.trim()} className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-300">{busy ? 'Saving…' : 'Save name'}</button></div></form></div>}
    </>
  )
}
