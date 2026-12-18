// Server-sent events from /api/chat. A network read can end in the middle of an
// event (the sources event alone is several KB), so callers keep a buffer and
// only complete events, which end with a blank line, are parsed.

export interface ChatStreamPayload {
  text?: string
  sources?: unknown
}

export interface SseParseResult {
  payloads: ChatStreamPayload[]
  // Text after the last complete event; pass it back in with the next read.
  rest: string
  done: boolean
}

export function parseSseBuffer(buffer: string): SseParseResult {
  const events = buffer.split('\n\n')
  const rest = events.pop() ?? ''
  const payloads: ChatStreamPayload[] = []

  for (const event of events) {
    const line = event.trim()
    if (!line.startsWith('data: ')) continue
    const raw = line.slice(6)
    if (raw === '[DONE]') return { payloads, rest: '', done: true }
    try {
      payloads.push(JSON.parse(raw) as ChatStreamPayload)
    } catch {
      // ignore a malformed event
    }
  }
  return { payloads, rest, done: false }
}
