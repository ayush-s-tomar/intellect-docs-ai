import { describe, it, expect } from 'vitest'
import { buildChatExportText } from './chat-export'

describe('buildChatExportText', () => {
  it('labels each turn and includes the header and footer', () => {
    const text = buildChatExportText(
      [
        { role: 'user', content: 'How many leave days?' },
        { role: 'assistant', content: '25 days (Chunk 1).' },
      ],
      new Date('2026-12-18T00:00:00Z')
    )
    expect(text).toContain('AskMyDocs - Chat Export')
    expect(text).toContain('You:\nHow many leave days?')
    expect(text).toContain('AskMyDocs:\n25 days (Chunk 1).')
    expect(text.trimEnd().endsWith('intellect-docs-ai.vercel.app')).toBe(true)
  })
})
