'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import { useSessionId } from '@/hooks/useSessionId'
import { UPLOAD, RATE_LIMIT } from '@/lib/config'

interface Message {
  role: 'user' | 'assistant'
  content: string
  sources?: { content: string; document_id: string; similarity?: number | null }[]
  rating?: 1 | -1
}

interface Document {
  id: string
  name: string
  created_at: string
  word_count?: number
  chunk_count?: number
  summary?: string
}

interface Toast {
  id: number
  message: string
  type: 'success' | 'error' | 'warning'
}

type ApiResponse<T> =
  | { success: true; data: T }
  | { success: false; error: string; code: string }

// "(Chunk 3)" becomes a #cite-3 link so it can be rendered as a clickable pill.
const linkCitations = (text: string) => text.replace(/\bChunk (\d+)/g, '[Chunk $1](#cite-$1)')

const WELCOME_MESSAGE: Message = {
  role: 'assistant',
  content: "Welcome. Upload a document, select it from the sidebar, then ask me anything. I'll answer strictly from your document and show you exactly where the answer came from.",
}

const EXAMPLE_QUESTIONS = [
  'What is this document about?',
  'Summarize the key points',
  'What are the important dates and numbers?',
]

const HANDBOOK_QUESTIONS = [
  'How many days of paid leave do I get?',
  'Who do I report a lost laptop to?',
  'What is the hotel cap in London?',
]

export default function Home() {
  const sessionId = useSessionId()

  const [messages, setMessages] = useState<Message[]>([WELCOME_MESSAGE])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<string>('')
  const [documents, setDocuments] = useState<Document[]>([])
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([])
  const [expandedSource, setExpandedSource] = useState<number | null>(null)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const hasConversationHistory = messages.filter(m => m.role === 'user').length >= 1
    && messages.filter(m => m.role === 'assistant').length >= 2

  const exampleQuestions = documents.some(
    d => selectedDocIds.includes(d.id) && /handbook/i.test(d.name)
  )
    ? HANDBOOK_QUESTIONS
    : EXAMPLE_QUESTIONS

  const showToast = (message: string, type: Toast['type'] = 'success', duration = 3000) => {
    const id = toastId.current++
    setToasts(prev => [...prev, { id, message, type }])
    if (duration > 0) {
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id))
      }, duration)
    }
  }

  const dismissToast = (id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }

  const fetchDocuments = useCallback(async () => {
    try {
      const res = await fetch('/api/documents', { headers: { 'x-session-id': sessionId } })
      const data: ApiResponse<Document[]> = await res.json()
      if (data.success) {
        setDocuments(data.data)
      } else {
        console.error('Failed to fetch documents:', data.error)
        setDocuments([])
      }
    } catch (err) {
      console.error('Failed to fetch documents:', err)
      setDocuments([])
    }
  }, [sessionId])

  useEffect(() => {
    if (!sessionId) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchDocuments()
  }, [sessionId, fetchDocuments])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const extractPdfText = async (file: File): Promise<string> => {
    const pdfjsLib = await import('pdfjs-dist')
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`

    const arrayBuffer = await file.arrayBuffer()
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
    let fullText = ''

    for (let i = 1; i <= pdf.numPages; i++) {
      setUploadProgress(`Reading page ${i} of ${pdf.numPages}...`)
      const page = await pdf.getPage(i)
      const content = await page.getTextContent()
      const pageText = content.items
        .map(item => ('str' in item ? item.str : ''))
        .join(' ')
      fullText += pageText + '\n'
    }

    return fullText
  }

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > UPLOAD.MAX_FILE_SIZE_BYTES) {
      showToast('File too large. Please upload a file under 5MB.', 'error', 5000)
      e.target.value = ''
      return
    }

    setUploading(true)
    setUploadProgress('Preparing...')

    try {
      let uploadFile = file

      if (file.type === 'application/pdf') {
        setUploadProgress('Extracting text from PDF...')
        const textContent = await extractPdfText(file)

        if (!textContent.trim()) {
          showToast('Could not extract text from this PDF. It may be a scanned image.', 'error', 5000)
          return
        }

        uploadFile = new File(
          [textContent],
          file.name.replace('.pdf', '.txt'),
          { type: 'text/plain' }
        )
      }

      setUploadProgress('Uploading...')
      const formData = new FormData()
      formData.append('file', uploadFile)
      formData.append('session_id', sessionId)

      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })

      interface UploadData {
        document: Document
        chunksCreated: number
        wordCount: number
        summary: string
      }

      const data: ApiResponse<UploadData> = await res.json()
      if (data.success) {
        await fetchDocuments()
        setSelectedDocIds(prev => [...prev, String(data.data.document.id)])
        setDocuments(prev => prev.map(d =>
          d.id === String(data.data.document.id)
            ? { ...d, word_count: data.data.wordCount, chunk_count: data.data.chunksCreated, summary: data.data.summary }
            : d
        ))
        showToast(`✓ "${file.name}" uploaded — ${data.data.chunksCreated} chunks indexed`, 'success')
      } else {
        if (data.code === 'RATE_LIMITED') {
          showToast(`Upload limit reached. Max ${RATE_LIMIT.UPLOAD.MAX_REQUESTS} uploads per hour.`, 'warning', 5000)
        } else {
          showToast('Upload failed: ' + data.error, 'error', 5000)
        }
      }
    } catch (err) {
      console.error(err)
      showToast('Upload failed. Check your connection and try again.', 'error', 5000)
    } finally {
      setUploading(false)
      setUploadProgress('')
      e.target.value = ''
    }
  }

  const handleTrySample = async () => {
    if (uploading || !sessionId) return
    setUploading(true)
    setUploadProgress('Loading sample handbook...')

    try {
      const sampleRes = await fetch('/samples/company-handbook.txt')
      if (!sampleRes.ok) throw new Error('Sample file not found')
      const blob = await sampleRes.blob()
      const file = new File([blob], 'company-handbook.txt', { type: 'text/plain' })

      setUploadProgress('Uploading...')
      const formData = new FormData()
      formData.append('file', file)
      formData.append('session_id', sessionId)

      const res = await fetch('/api/upload', { method: 'POST', body: formData })
      const data: ApiResponse<{ document: Document; chunksCreated: number; wordCount: number; summary: string }> = await res.json()

      if (data.success) {
        await fetchDocuments()
        setSelectedDocIds(prev => [...prev, String(data.data.document.id)])
        setDocuments(prev => prev.map(d =>
          d.id === String(data.data.document.id)
            ? { ...d, word_count: data.data.wordCount, chunk_count: data.data.chunksCreated, summary: data.data.summary }
            : d
        ))
        showToast(`✓ Sample handbook loaded: ${data.data.chunksCreated} chunks indexed. Try a question below.`, 'success', 4000)
      } else if (data.code === 'RATE_LIMITED') {
        showToast(`Upload limit reached. Max ${RATE_LIMIT.UPLOAD.MAX_REQUESTS} uploads per hour.`, 'warning', 5000)
      } else {
        showToast('Could not load the sample: ' + data.error, 'error', 5000)
      }
    } catch (err) {
      console.error(err)
      showToast('Could not load the sample. Please try again.', 'error', 5000)
    } finally {
      setUploading(false)
      setUploadProgress('')
    }
  }

  const handleClearAll = async () => {
    if (documents.length === 0) return

    const results = await Promise.allSettled(
      documents.map(async doc => {
        const res = await fetch('/api/documents', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json', 'x-session-id': sessionId },
          body: JSON.stringify({ id: doc.id }),
        })
        const data: ApiResponse<{ deleted: boolean }> = await res.json()
        if (!data.success) throw new Error(data.error)
        return doc.id
      })
    )

    const deletedIds = results
      .filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled')
      .map(r => r.value)
    const failedCount = results.length - deletedIds.length

    setDocuments(prev => prev.filter(d => !deletedIds.includes(d.id)))
    setSelectedDocIds(prev => prev.filter(id => !deletedIds.includes(id)))

    if (failedCount > 0) {
      showToast(`${failedCount} document${failedCount > 1 ? 's' : ''} could not be deleted. Please try again.`, 'error', 5000)
    } else {
      showToast(`${deletedIds.length} document${deletedIds.length > 1 ? 's' : ''} deleted`, 'success')
    }
  }

  const handleDeleteDocument = async (id: string) => {
    try {
      const res = await fetch('/api/documents', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', 'x-session-id': sessionId },
        body: JSON.stringify({ id }),
      })
      const data: ApiResponse<{ deleted: boolean }> = await res.json()
      if (!data.success) {
        showToast('Delete failed: ' + data.error, 'error', 4000)
        return
      }
      setDocuments(prev => prev.filter(d => d.id !== id))
      setSelectedDocIds(prev => prev.filter(did => did !== id))
      showToast('Document deleted', 'success', 2000)
    } catch (err) {
      console.error('Delete failed:', err)
      showToast('Delete failed. Please try again.', 'error', 4000)
    }
  }

  const toggleDocSelection = (id: string) => {
    setSelectedDocIds(prev =>
      prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id]
    )
  }

  const handleExportChat = () => {
    if (messages.length <= 1) return

    // eslint-disable-next-line react-hooks/purity
    const timestamp = Date.now()
    const lines: string[] = []
    lines.push('AskMyDocs - Chat Export')
    lines.push('========================')
    lines.push(`Date: ${new Date().toLocaleDateString()}`)
    lines.push('')

    messages.forEach(msg => {
      lines.push(msg.role === 'user' ? 'You:' : 'AskMyDocs:')
      lines.push(msg.content)
      lines.push('')
    })

    lines.push('========================')
    lines.push('Exported from AskMyDocs — intellect-docs-ai.vercel.app')

    const blob = new Blob([lines.join('\n')], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `askmydocs-chat-${timestamp}.txt`
    a.click()
    URL.revokeObjectURL(url)
    showToast('Chat exported successfully', 'success', 2000)
  }

  const openCitation = (messageIndex: number, chunkNumber: number) => {
    setExpandedSource(chunkNumber - 1 + messageIndex * 100)
    setTimeout(() => {
      document.getElementById(`src-${messageIndex}-${chunkNumber - 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 50)
  }

  const handleNewChat = () => {
    if (loading) return
    setMessages([WELCOME_MESSAGE])
    setInput('')
    setExpandedSource(null)
  }

  const handleFeedback = async (index: number, rating: 1 | -1) => {
    const msg = messages[index]
    if (!msg || msg.rating || !sessionId) return
    const prior = messages[index - 1]
    const question = prior && prior.role === 'user' ? prior.content.slice(0, 500) : ''

    setMessages(prev => prev.map((m, i) => (i === index ? { ...m, rating } : m)))
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_id: sessionId,
          rating,
          question,
          answer: msg.content.slice(0, 2000),
          sourcesCount: msg.sources?.length ?? 0,
        }),
      })
      const data: ApiResponse<{ saved: boolean }> = await res.json()
      if (!data.success) throw new Error(data.error)
    } catch {
      setMessages(prev => prev.map((m, i) => (i === index ? { ...m, rating: undefined } : m)))
      showToast('Could not save feedback. Please try again.', 'error', 3000)
    }
  }

  const handleCopy = async (text: string, index: number) => {
    await navigator.clipboard.writeText(text)
    setCopiedIndex(index)
    setTimeout(() => setCopiedIndex(null), 2000)
  }

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!input.trim() || loading) return
    if (selectedDocIds.length === 0) {
      showToast('Please select a document from the sidebar first.', 'warning', 3000)
      return
    }

    const userMsg: Message = { role: 'user', content: input }
    setMessages(prev => [...prev, userMsg])
    setInput('')
    setLoading(true)

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [...messages, userMsg],
          selectedDocIds,
          session_id: sessionId,
        }),
      })

      if (res.status === 429) {
        showToast('Too many requests. Please wait a minute before asking again.', 'warning', 5000)
        setLoading(false)
        return
      }

      if (!res.ok || !res.body) {
        const data: ApiResponse<never> = await res.json()
        const message = !data.success ? data.error : 'Something went wrong.'
        const isDailyLimit = /daily token limit/i.test(message)
        setMessages(prev => [
          ...prev,
          { role: 'assistant', content: isDailyLimit ? `⏳ Demo limit reached. ${message}` : `❌ ${message}` },
        ])
        showToast(message, isDailyLimit ? 'warning' : 'error', 5000)
        setLoading(false)
        return
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      const assistantMsg: Message = { role: 'assistant', content: '', sources: [] }
      setMessages(prev => [...prev, assistantMsg])

      // A network read can end in the middle of an SSE event (the sources
      // event alone is several KB), so buffer and only parse complete events,
      // which end with a blank line.
      let buffer = ''
      let streamDone = false

      while (!streamDone) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })

        const events = buffer.split('\n\n')
        buffer = events.pop() ?? ''

        for (const event of events) {
          const line = event.trim()
          if (!line.startsWith('data: ')) continue
          const raw = line.slice(6)
          if (raw === '[DONE]') {
            streamDone = true
            break
          }
          try {
            const parsed = JSON.parse(raw)
            setMessages(prev => {
              const last = prev[prev.length - 1]
              const updated: Message = {
                ...last,
                sources: parsed.sources ?? last.sources,
                content: parsed.text ? last.content + parsed.text : last.content,
              }
              return [...prev.slice(0, -1), updated]
            })
          } catch {
            // ignore malformed SSE event
          }
        }
      }
    } catch (err) {
      console.error('Chat request failed:', err)
      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: '❌ Something went wrong. Please try again.' },
      ])
      showToast('Connection error. Please try again.', 'error', 4000)
    } finally {
      setLoading(false)
    }
  }

  const getFileIcon = (name: string) => {
    if (name.endsWith('.pdf') || name.endsWith('.txt')) return '📄'
    if (name.endsWith('.md')) return '📝'
    return '📃'
  }

  const toastStyles = {
    success: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400',
    error: 'bg-red-500/10 border-red-500/30 text-red-400',
    warning: 'bg-amber-500/10 border-amber-500/30 text-amber-400',
  }

  return (
    <div className="flex h-screen bg-[#0a0a0f] text-slate-100 font-sans overflow-hidden">

      <div className="ambient-orb ambient-orb-1" />
      <div className="ambient-orb ambient-orb-2" />

      <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className={`flex items-start justify-between gap-3 px-4 py-3 rounded-xl border text-xs tracking-wide transition-all ${toastStyles[toast.type]}`}
          >
            <span>{toast.message}</span>
            <button
              onClick={() => dismissToast(toast.id)}
              className="opacity-60 hover:opacity-100 text-sm leading-none flex-shrink-0 mt-0.5"
            >
              ✕
            </button>
          </div>
        ))}
      </div>

      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-20 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`
        fixed md:relative z-30 md:z-auto
        w-72 h-full
        glass-card border-r border-slate-800/40
        flex flex-col
        transition-transform duration-300
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>

        <div className="p-5 border-b border-slate-800/40">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-sm font-bold tracking-widest text-white uppercase">AskMyDocs</span>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="md:hidden text-slate-500 hover:text-white text-lg leading-none"
            >
              ✕
            </button>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 tracking-wider">RAG · Groq · Supabase</p>
          <div className="flex items-center gap-1.5 mt-2">
            <span className="text-[11px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full tracking-wider">
              Hybrid Search
            </span>
          </div>
        </div>

        <div className="p-4 border-b border-slate-800/40">
          <label className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-xs font-semibold tracking-wider uppercase transition-all cursor-pointer border ${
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
              onChange={handleUpload}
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
              onClick={handleTrySample}
              className="w-full mt-3 py-2 px-4 rounded-lg text-xs font-semibold tracking-wider uppercase border border-slate-700 text-slate-300 hover:text-emerald-400 hover:border-emerald-500/30 transition-colors"
            >
              Try the sample
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-widest">
              Documents ({documents.length})
            </p>
            {documents.length > 0 && (
              <button
                onClick={handleClearAll}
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
              className={`flex items-center gap-3 p-3 rounded-lg border transition-all group cursor-pointer ${
                selectedDocIds.includes(doc.id)
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-slate-900/40 border-slate-800/40 hover:border-slate-700/60'
              }`}
              onClick={() => toggleDocSelection(doc.id)}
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
                {doc.word_count && (
                  <span className="text-[11px] text-slate-400 mt-0.5">
                    {doc.word_count.toLocaleString()} words · {doc.chunk_count} chunks
                  </span>
                )}
                {doc.summary && (
                  <span className="text-[11px] text-slate-500 mt-1 leading-relaxed line-clamp-2">
                    {doc.summary}
                  </span>
                )}
              </div>

              <button
                onClick={e => { e.stopPropagation(); handleDeleteDocument(doc.id) }}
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

      <main className="flex-1 flex flex-col h-full overflow-hidden relative z-10">

        <header className="h-14 border-b border-slate-800/40 bg-[#0a0a0f]/80 backdrop-blur flex items-center justify-between px-3 sm:px-6 flex-shrink-0">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="Open documents sidebar"
              className="md:hidden text-slate-500 hover:text-white transition-colors mr-1"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <span className="hidden sm:inline text-xs text-slate-500 uppercase tracking-widest">Workspace</span>
            {selectedDocIds.length > 0 && (
              <span className="hidden sm:inline text-[11px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-full">
                {selectedDocIds.length} doc{selectedDocIds.length > 1 ? 's' : ''} active
              </span>
            )}
            {hasConversationHistory && (
              <span className="hidden sm:flex text-[11px] bg-sky-500/10 text-sky-400 border border-sky-500/20 px-2 py-0.5 rounded-full items-center gap-1">
                <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8-1.17 0-2.29-.2-3.31-.56L3 21l1.56-4.69C3.57 15.02 3 13.56 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                </svg>
                Remembers context
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            {messages.length > 1 && (
              <button
                onClick={handleNewChat}
                disabled={loading}
                className="text-[11px] uppercase tracking-wider text-slate-500 hover:text-emerald-400 border border-slate-800 hover:border-emerald-500/30 px-3 py-1.5 rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                New chat
              </button>
            )}
            {messages.length > 1 && (
              <button
                onClick={handleExportChat}
                className="text-[11px] uppercase tracking-wider text-slate-500 hover:text-emerald-400 border border-slate-800 hover:border-emerald-500/30 px-3 py-1.5 rounded-lg transition-all"
              >
                Export Chat
              </button>
            )}
            <Link
              href="/eval"
              className="text-[11px] uppercase tracking-wider text-slate-400 hover:text-emerald-400 transition-colors"
            >
              Eval
            </Link>
            <a
              href="https://github.com/ayush-s-tomar/intellect-docs-ai"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] uppercase tracking-wider text-slate-400 hover:text-emerald-400 transition-colors"
            >
              GitHub
            </a>
          </div>
        </header>

        <section className="flex-1 overflow-y-auto px-3 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto space-y-6">
            {messages.length === 1 && documents.length === 0 && (
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 px-5 py-6 sm:px-8 sm:py-8 text-center">
                <h2 className="text-lg sm:text-xl font-semibold text-white">
                  Ask your documents. Get answers you can verify.
                </h2>
                <p className="text-sm text-slate-400 mt-2 max-w-xl mx-auto">
                  Every answer cites the exact chunks it came from, with real cosine similarity. No signup.
                </p>
                <div className="grid sm:grid-cols-3 gap-3 mt-5 text-left">
                  {[
                    ['1. Add a document', 'Upload a .txt, .md or .pdf, or use the sample.'],
                    ['2. Ask a question', 'Plain English. Follow-ups remember context.'],
                    ['3. Check the sources', 'Open any chunk to see the text behind the answer.'],
                  ].map(([title, body]) => (
                    <div key={title} className="rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-3">
                      <p className="text-xs font-semibold text-emerald-400">{title}</p>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{body}</p>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleTrySample}
                  disabled={uploading || !sessionId}
                  className="mt-5 px-6 py-2.5 rounded-xl text-xs font-semibold tracking-wider uppercase bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  {uploading ? 'Loading...' : 'Try the sample document'}
                </button>
              </div>
            )}

            {messages.length === 1 && documents.length === 0 && (
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/5 px-5 py-6 sm:px-8 sm:py-8 text-center">
                <h2 className="text-lg sm:text-xl font-semibold text-white">
                  Ask your documents. Get answers you can verify.
                </h2>
                <p className="text-sm text-slate-400 mt-2 max-w-xl mx-auto">
                  Every answer cites the exact chunks it came from, with real cosine similarity. No signup.
                </p>
                <div className="grid sm:grid-cols-3 gap-3 mt-5 text-left">
                  {[
                    ['1. Add a document', 'Upload a .txt, .md or .pdf, or use the sample.'],
                    ['2. Ask a question', 'Plain English. Follow-ups remember context.'],
                    ['3. Check the sources', 'Open any chunk to see the text behind the answer.'],
                  ].map(([title, body]) => (
                    <div key={title} className="rounded-xl border border-slate-800 bg-slate-900/40 px-4 py-3">
                      <p className="text-xs font-semibold text-emerald-400">{title}</p>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{body}</p>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleTrySample}
                  disabled={uploading || !sessionId}
                  className="mt-5 px-6 py-2.5 rounded-xl text-xs font-semibold tracking-wider uppercase bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  {uploading ? 'Loading...' : 'Try the sample document'}
                </button>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-2xl w-full ${msg.role === 'user' ? 'flex justify-end' : ''}`}>

                  <p className={`text-[11px] uppercase tracking-widest mb-1.5 ${
                    msg.role === 'user' ? 'text-right text-slate-400' : 'text-slate-400'
                  }`}>
                    {msg.role === 'user' ? 'You' : 'AskMyDocs'}
                  </p>

                  <div className={`px-5 py-4 rounded-xl text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-slate-800 border border-slate-700/50 text-slate-200 inline-block'
                      : 'glass-card border border-slate-800/60 text-slate-300 w-full relative z-10'
                  }`}>
                    {msg.role === 'assistant' ? (
                      <div className="markdown-body [&_p]:mb-3 [&_p:last-child]:mb-0 [&_strong]:text-slate-100 [&_strong]:font-semibold [&_em]:text-slate-300 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-3 [&_li]:mb-1 [&_code]:bg-slate-800 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-[13px] [&_code]:text-emerald-300 [&_pre]:bg-slate-950 [&_pre]:p-3 [&_pre]:rounded-lg [&_pre]:overflow-x-auto [&_pre]:mb-3 [&_a]:text-emerald-400 [&_a]:underline [&_h1]:text-base [&_h1]:font-bold [&_h1]:mb-2 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:mb-2 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:mb-1.5 [&_blockquote]:border-l-2 [&_blockquote]:border-slate-700 [&_blockquote]:pl-3 [&_blockquote]:text-slate-400 [&_blockquote]:italic">
                        <ReactMarkdown
                          components={{
                            a: ({ href, children }) => {
                              const m = href?.match(/^#cite-(\d+)$/)
                              if (!m) return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
                              return (
                                <button
                                  type="button"
                                  onClick={() => openCitation(i, Number(m[1]))}
                                  className="mx-0.5 px-1.5 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-medium text-emerald-300 no-underline hover:bg-emerald-500/20 transition-colors"
                                >
                                  {children}
                                </button>
                              )
                            },
                          }}
                        >
                          {linkCitations(msg.content)}
                        </ReactMarkdown>
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    )}

                    {msg.role === 'assistant' && msg.content && (
                      <div className="mt-3 flex items-center justify-end gap-2">
                        {i > 0 && msg.sources && msg.sources.length > 0 && !(loading && i === messages.length - 1) && (
                          <>
                            <span
                              className="text-[11px] text-slate-500 mr-1"
                              title="Saves your question and this answer to help improve AskMyDocs"
                            >
                              {msg.rating ? 'Thanks for the feedback' : 'Helpful?'}
                            </span>
                            <button
                              onClick={() => handleFeedback(i, 1)}
                              disabled={!!msg.rating}
                              aria-label="Helpful answer"
                              className={`text-sm px-2 py-1 rounded-lg border transition-all disabled:cursor-default ${
                                msg.rating === 1
                                  ? 'border-emerald-500/40 bg-emerald-500/10'
                                  : 'border-slate-700 hover:border-emerald-500/30 disabled:opacity-40'
                              }`}
                            >
                              👍
                            </button>
                            <button
                              onClick={() => handleFeedback(i, -1)}
                              disabled={!!msg.rating}
                              aria-label="Unhelpful answer"
                              className={`text-sm px-2 py-1 rounded-lg border transition-all disabled:cursor-default ${
                                msg.rating === -1
                                  ? 'border-red-500/40 bg-red-500/10'
                                  : 'border-slate-700 hover:border-red-500/30 disabled:opacity-40'
                              }`}
                            >
                              👎
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => handleCopy(msg.content, i)}
                          className="text-[11px] uppercase tracking-wider px-3 py-1.5 rounded-lg border transition-all border-slate-700 text-slate-500 hover:text-emerald-400 hover:border-emerald-500/30"
                        >
                          {copiedIndex === i ? '✓ Copied!' : 'Copy'}
                        </button>
                      </div>
                    )}

                    {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-slate-800/60 space-y-2">
                        <p className="text-[11px] uppercase tracking-widest text-slate-400 mb-2">
                          Sources ({msg.sources.length} chunks · hybrid search · % = cosine similarity)
                        </p>
                        {msg.sources.map((src, si) => (
                          <div key={si} id={`src-${i}-${si}`} className="rounded-lg border border-slate-800 overflow-hidden">
                            <button
                              onClick={() => setExpandedSource(expandedSource === si + i * 100 ? null : si + i * 100)}
                              className="w-full flex items-center justify-between px-3 py-2 bg-slate-900/60 hover:bg-slate-900 transition-colors text-left"
                            >
                              <span className="text-[11px] text-emerald-400 uppercase tracking-wider flex items-center gap-2">
                                Chunk {si + 1}
                                {src.similarity && (
                                  <span className="flex items-center gap-1.5 normal-case tracking-normal">
                                    <span className="w-12 h-1 bg-slate-800 rounded-full overflow-hidden">
                                      <span
                                        className="h-full bg-emerald-400 block"
                                        style={{ width: `${Math.min(src.similarity, 100)}%` }}
                                      />
                                    </span>
                                    <span className="text-slate-500">{src.similarity}%</span>
                                  </span>
                                )}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {expandedSource === si + i * 100 ? '▲ hide' : '▼ show'}
                              </span>
                            </button>
                            {expandedSource === si + i * 100 && (
                              <div className="px-3 py-2 bg-slate-950/60">
                                <p className="text-[11px] text-slate-400 leading-relaxed">
                                  {src.content}
                                </p>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="glass-card border border-slate-800/60 rounded-xl px-5 py-4">
                  <div className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </section>

        <footer className="p-3 sm:p-6 border-t border-slate-800/40 flex-shrink-0">
          {messages.length === 1 && selectedDocIds.length > 0 && (
            <div className="max-w-3xl mx-auto mb-3 flex flex-wrap gap-2">
              {exampleQuestions.map(q => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setInput(q)}
                  className="text-xs px-3 py-1.5 rounded-full border border-slate-700 text-slate-400 hover:text-emerald-400 hover:border-emerald-500/30 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={handleSendMessage} className="max-w-3xl mx-auto flex items-center gap-3">
            <input
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder={selectedDocIds.length === 0 ? "Select a document first..." : "Ask anything about your document..."}
              disabled={loading || selectedDocIds.length === 0}
              className="flex-1 bg-[#0d0d14] border border-slate-800 text-slate-200 rounded-xl px-5 py-3.5 text-sm focus:outline-none focus:border-emerald-500/40 input-glow placeholder:text-slate-400 disabled:opacity-40 transition-colors"
            />
            <button
              type="submit"
              disabled={loading || !input.trim() || selectedDocIds.length === 0}
              className="px-5 py-3.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-xl text-xs font-semibold uppercase tracking-wider hover:bg-emerald-500/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
            >
              Send
            </button>
          </form>
          <p className="text-center text-[11px] text-slate-500 mt-3 tracking-wider">
            Answers grounded strictly in your uploaded documents
            {hasConversationHistory && ' · remembers recent conversation'}
          </p>
        </footer>
      </main>
    </div>
  )
}