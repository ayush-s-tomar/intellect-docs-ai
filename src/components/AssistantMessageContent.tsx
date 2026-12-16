'use client'

import ReactMarkdown from 'react-markdown'

const linkCitations = (text: string) => text.replace(/\bChunk (\d+)/g, '[Chunk $1](#cite-$1)')

export default function AssistantMessageContent({
  content,
  messageIndex,
  onOpenCitation,
}: {
  content: string
  messageIndex: number
  onOpenCitation: (messageIndex: number, chunkNumber: number) => void
}) {
  return (
    <div className="markdown-body [&_p]:mb-3 [&_p:last-child]:mb-0 [&_strong]:text-slate-100 [&_strong]:font-semibold [&_em]:text-slate-300 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-3 [&_li]:mb-1 [&_code]:bg-slate-800 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-[13px] [&_code]:text-emerald-300 [&_pre]:bg-slate-950 [&_pre]:p-3 [&_pre]:rounded-lg [&_pre]:overflow-x-auto [&_pre]:mb-3 [&_a]:text-emerald-400 [&_a]:underline [&_h1]:text-base [&_h1]:font-bold [&_h1]:mb-2 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:mb-2 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:mb-1.5 [&_blockquote]:border-l-2 [&_blockquote]:border-slate-700 [&_blockquote]:pl-3 [&_blockquote]:text-slate-400 [&_blockquote]:italic">
      <ReactMarkdown
        components={{
          a: ({ href, children }) => {
            const match = href?.match(/^#cite-(\d+)$/)
            if (!match) return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
            return (
              <button
                type="button"
                aria-label={`Open source passage for chunk ${match[1]}`}
                onClick={() => onOpenCitation(messageIndex, Number(match[1]))}
                className="mx-0.5 px-1.5 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-medium text-emerald-300 no-underline hover:bg-emerald-500/20 transition-colors"
              >
                {children}
              </button>
            )
          },
        }}
      >
        {linkCitations(content)}
      </ReactMarkdown>
    </div>
  )
}
