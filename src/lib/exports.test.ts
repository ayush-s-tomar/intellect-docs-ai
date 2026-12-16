import { describe, expect, it } from 'vitest'
import { createCitationCopy } from './answerExport'
import { toEvaluationCsv } from './evalExport'

describe('createCitationCopy', () => {
  it('includes source excerpts in plain text and link anchors in rich HTML', () => {
    const result = createCitationCopy('The policy is 14 days (Chunk 1).', [{ content: 'Employees receive 14 days.' }])
    expect(result.plainText).toContain('[Chunk 1] Employees receive 14 days.')
    expect(result.html).toContain('href="#source-1"')
    expect(result.html).toContain('id="source-1"')
  })

  it('does not generate links to missing sources and escapes HTML', () => {
    const result = createCitationCopy('<script>Chunk 2</script>', [])
    expect(result.html).not.toContain('<script>')
    expect(result.html).toContain('&lt;script&gt;')
    expect(result.html).not.toContain('href=')
  })
})

describe('toEvaluationCsv', () => {
  it('quotes cells and escapes embedded quotes, commas, and newlines', () => {
    const csv = toEvaluationCsv([{
      topic: 'Dates, values',
      question: 'Say "yes"?',
      answer: 'line one\nline two',
      score: 8,
      reason: 'Looks good',
      avgSimilarity: 72.5,
      chunksRetrieved: 2,
      check: 'PASS',
      citationCheck: 'PASS',
    }])
    expect(csv).toContain('"Dates, values"')
    expect(csv).toContain('"Say ""yes""?"')
    expect(csv).toContain('"line one\nline two"')
    expect(csv.split('\r\n')).toHaveLength(2)
  })
})
