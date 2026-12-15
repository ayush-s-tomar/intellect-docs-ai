'use client'

interface Document {
  id: string
  name: string
  created_at: string
  word_count?: number
  chunk_count?: number
  summary?: string
}

export default function DocumentSidebar({
  sidebarOpen,
  documents,
  selectedDocIds,
  uploading,
  uploadProgress,
  onClose,
  onUpload,
  onTrySample,
  onClearAll,
  onToggleDocSelection,
  onDeleteDocument,
}: {
  sidebarOpen: boolean
  documents: Document[]
  selectedDocIds: string[]
  uploading: boolean
  uploadProgress: string
  onClose: () => void
  onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void
  onTrySample: () => void
  onClearAll: () => void
  onToggleDocSelection: (id: string) => void
  onDeleteDocument: (id: string) => void
}) {
  const getFileIcon = (name: string) => {
    if (name.endsWith('.pdf') || name.endsWith('.txt')) return '📄'
    if (name.endsWith('.md')) return '📝'
    return '📃'
  }

  return (
    <>
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-20 md:hidden"
          onClick={() => onClose()}
        />
      )}

      <aside className={`
        fixed md:relative z-30 md:z-auto
        w-72 h-full
        app-sidebar glass-card border-r border-slate-800/40
        flex flex-col
        transition-transform duration-300
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>

        <div className="p-5 border-b border-slate-800/40">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="app-brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M6 5.5h8.5L18 9v9.5H6z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="M14 5.5V9h4M9 12h6M9 15h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></span>
              <span className="text-sm font-semibold tracking-tight text-white">AskMyDocs</span>
            </div>
            <button
              onClick={() => onClose()}
              className="md:hidden text-slate-500 hover:text-white text-lg leading-none"
            >
              ✕
            </button>
          </div>
          <p className="brand-caption text-[11px] text-slate-500 mt-1 tracking-wider">Your documents, with receipts.</p>
          <div className="flex items-center gap-1.5 mt-2">
            <span className="text-[11px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full tracking-wider">
              Hybrid Search
            </span>
          </div>
        </div>

        <div className="p-4 border-b border-slate-800/40">
          <label className={`upload-button w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold tracking-wider uppercase transition-all cursor-pointer border ${
            uploading
              ? 'bg-slate-800 border-slate-700 text-slate-500 cursor-not-allowed'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20'
          }`}>
            {uploading ? (
              <div className="flex flex-col items-center gap-1 py-0.5">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 border border-slate-500 border-t-transparent rounded-full animate-spin" />
                  <span>Processing...</span>
                </div>
                {uploadProgress && (
                  <span className="text-[11px] text-slate-400 tracking-wider normal-case">
                    {uploadProgress}
                  </span>
                )}
              </div>
            ) : (
              <>
                <span className="text-base leading-none">+</span>
                Upload Document
              </>
            )}
            <input
              type="file"
              className="hidden"
              accept=".txt,.pdf,.md"
              disabled={uploading}
              onChange={onUpload}
            />
          </label>

          {!uploading && (
            <p className="text-[11px] text-slate-500 text-center mt-2 tracking-wider">
              TXT · PDF · MD · Max 5MB
            </p>
          )}

          {!uploading && documents.length === 0 && (
            <button
              type="button"
              onClick={onTrySample}
              className="w-full mt-3 py-2 px-4 rounded-lg text-xs font-semibold tracking-wider uppercase border border-slate-700 text-slate-300 hover:text-emerald-400 hover:border-emerald-500/30 transition-colors"
            >
              Try the sample
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          <div className="flex items-center justify-between mb-3">
            <p className="doc-list-heading text-[11px] font-semibold text-slate-400 uppercase tracking-widest">
              Documents ({documents.length})
            </p>
            {documents.length > 0 && (
              <button
                onClick={onClearAll}
                className="text-[11px] uppercase tracking-wider text-slate-400 hover:text-red-400 transition-colors"
              >
                Clear All
              </button>
            )}
          </div>

          {documents.length === 0 && (
            <div className="text-center py-8">
              <p className="text-xs text-slate-400">No documents yet.</p>
              <p className="text-xs text-slate-500 mt-1">Upload a .txt, .md or .pdf to begin.</p>
            </div>
          )}

          {documents.map(doc => (
            <div
              key={doc.id}
              className={`app-doc-card flex items-center gap-3 p-3 rounded-lg border transition-all group cursor-pointer ${
                selectedDocIds.includes(doc.id)
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-slate-900/40 border-slate-800/40 hover:border-slate-700/60'
              }`}
              onClick={() => onToggleDocSelection(doc.id)}
            >
              <div className={`w-3.5 h-3.5 rounded border flex-shrink-0 flex items-center justify-center transition-all ${
                selectedDocIds.includes(doc.id)
                  ? 'bg-emerald-500 border-emerald-500'
                  : 'border-slate-600'
              }`}>
                {selectedDocIds.includes(doc.id) && (
                  <svg className="w-2 h-2 text-black" fill="currentColor" viewBox="0 0 12 12">
                    <path d="M10 3L5 8.5 2 5.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/>
                  </svg>
                )}
              </div>

              <div className="flex flex-col flex-1 min-w-0">
                <span className="text-xs text-slate-300 truncate group-hover:text-white transition-colors">
                  {getFileIcon(doc.name)} {doc.name}
                </span>
                {doc.word_count && doc.chunk_count ? (
                  <span className="text-[11px] text-slate-400 mt-0.5">
                    {doc.word_count.toLocaleString()} words · {doc.chunk_count} chunks
                  </span>
                ) : doc.chunk_count !== undefined ? (
                  <span className="text-[11px] text-slate-400 mt-0.5">
                    {doc.chunk_count} chunks indexed
                  </span>
                ) : null}
                {doc.summary && (
                  <span className="text-[11px] text-slate-500 mt-1 leading-relaxed line-clamp-2">
                    {doc.summary}
                  </span>
                )}
              </div>

              <button
                onClick={e => { e.stopPropagation(); onDeleteDocument(doc.id) }}
                aria-label="Delete document"
                className="opacity-100 md:opacity-0 md:group-hover:opacity-100 text-slate-400 hover:text-red-400 transition-all text-xs leading-none"
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-slate-800/40">
          <p className="text-[11px] text-slate-400 text-center">
            {selectedDocIds.length} of {documents.length} selected
          </p>
        </div>
      </aside>
    </>
  )
}
