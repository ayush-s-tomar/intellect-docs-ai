import type { Message } from '@/lib/chat-types'

// Plain-text transcript used by the "Export chat" button.
export function buildChatExportText(messages: Pick<Message, 'role' | 'content'>[], date: Date = new Date()): string {
  const lines: string[] = []
  lines.push('AskMyDocs - Chat Export')
  lines.push('========================')
  lines.push(`Date: ${date.toLocaleDateString()}`)
  lines.push('')

  messages.forEach(msg => {
    lines.push(msg.role === 'user' ? 'You:' : 'AskMyDocs:')
    lines.push(msg.content)
    lines.push('')
  })

  lines.push('========================')
  lines.push('Exported from AskMyDocs — intellect-docs-ai.vercel.app')
  return lines.join('\n')
}
