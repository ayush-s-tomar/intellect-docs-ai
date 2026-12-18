import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { chunkText } from './chunker'
import { HANDBOOK_CASES, containsFact } from './retrievalEval'

// The sample handbook is the corpus for the retrieval check. These tests keep it
// large enough to be a meaningful benchmark and keep every question answerable.
const handbook = readFileSync(join(process.cwd(), 'public', 'samples', 'company-handbook.txt'), 'utf8')

describe('sample handbook', () => {
  it('is split into at least 10 chunks, so hit@5 is not trivially 100%', () => {
    expect(chunkText(handbook).length).toBeGreaterThanOrEqual(10)
  })

  it('contains every retrieval-check fact exactly once', () => {
    const chunks = chunkText(handbook)
    for (const { question, fact } of HANDBOOK_CASES) {
      const normalized = handbook.toLowerCase().replace(/\s+/g, ' ')
      const occurrences = normalized.split(fact.toLowerCase().replace(/\s+/g, ' ')).length - 1
      expect(occurrences, `"${fact}" for "${question}"`).toBe(1)
      expect(chunks.some(c => containsFact(c, fact)), `"${fact}" is cut by chunking`).toBe(true)
    }
  })

  it('has no duplicate questions', () => {
    const questions = HANDBOOK_CASES.map(c => c.question)
    expect(new Set(questions).size).toBe(questions.length)
  })
})
