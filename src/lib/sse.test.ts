import { describe, it, expect } from 'vitest'
import { parseSseBuffer } from './sse'

describe('parseSseBuffer', () => {
  it('parses complete events and keeps the unfinished tail', () => {
    const buffer = 'data: {"text":"Hel"}\n\ndata: {"text":"lo"}\n\ndata: {"te'
    const result = parseSseBuffer(buffer)
    expect(result.payloads).toEqual([{ text: 'Hel' }, { text: 'lo' }])
    expect(result.rest).toBe('data: {"te')
    expect(result.done).toBe(false)
  })

  it('does not lose an event that is split across two reads', () => {
    const first = parseSseBuffer('data: {"sources":[{"content":"a"}')
    expect(first.payloads).toEqual([])
    const second = parseSseBuffer(first.rest + ']}\n\n')
    expect(second.payloads).toEqual([{ sources: [{ content: 'a' }] }])
  })

  it('stops at [DONE]', () => {
    const result = parseSseBuffer('data: {"text":"x"}\n\ndata: [DONE]\n\ndata: {"text":"ignored"}\n\n')
    expect(result.payloads).toEqual([{ text: 'x' }])
    expect(result.done).toBe(true)
  })

  it('skips malformed and non-data events', () => {
    const result = parseSseBuffer('data: not json\n\n: comment\n\ndata: {"text":"ok"}\n\n')
    expect(result.payloads).toEqual([{ text: 'ok' }])
  })
})
