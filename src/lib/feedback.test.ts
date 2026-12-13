import { describe, it, expect } from 'vitest'
import { feedbackRequestSchema } from './validation'

const SESSION = '3f2b8c1e-5d4a-4b7e-9c61-0a1b2c3d4e5f'

describe('feedbackRequestSchema', () => {
  it('accepts a thumbs up and a thumbs down', () => {
    expect(feedbackRequestSchema.safeParse({ session_id: SESSION, rating: 1 }).success).toBe(true)
    expect(feedbackRequestSchema.safeParse({ session_id: SESSION, rating: -1 }).success).toBe(true)
  })

  it('rejects any other rating', () => {
    expect(feedbackRequestSchema.safeParse({ session_id: SESSION, rating: 5 }).success).toBe(false)
    expect(feedbackRequestSchema.safeParse({ session_id: SESSION, rating: 0 }).success).toBe(false)
  })

  it('rejects a non-UUID session id', () => {
    expect(feedbackRequestSchema.safeParse({ session_id: 'abc', rating: 1 }).success).toBe(false)
  })

  it('rejects oversized text and fills defaults', () => {
    expect(feedbackRequestSchema.safeParse({ session_id: SESSION, rating: 1, answer: 'x'.repeat(2001) }).success).toBe(false)
    const ok = feedbackRequestSchema.parse({ session_id: SESSION, rating: -1 })
    expect(ok.question).toBe('')
    expect(ok.sourcesCount).toBe(0)
  })
})