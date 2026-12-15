import { describe, expect, it } from 'vitest'
import { checkCitationRanges, runAnswerCheck } from './evalChecks'

describe('runAnswerCheck', () => {
  it('reports N/A when no deterministic constraint is configured', () => {
    expect(runAnswerCheck('A descriptive answer.', undefined, [])).toBe('N/A')
  })

  it('passes a number check and fails when no number is present', () => {
    expect(runAnswerCheck('It lasts 12 weeks.', 'contains_number', [])).toBe('PASS')
    expect(runAnswerCheck('It lasts several weeks.', 'contains_number', [])).toBe('FAIL')
  })

  it('checks any expected keyword case-insensitively', () => {
    expect(runAnswerCheck('The process uses Vaultline.', undefined, ['security', 'vaultline'])).toBe('PASS')
    expect(runAnswerCheck('A secure password is required.', undefined, ['security', 'vaultline'])).toBe('FAIL')
  })

  it('requires the grounding refusal phrase for a not-found probe', () => {
    expect(runAnswerCheck('This is not found in the document.', 'not_found', [])).toBe('PASS')
    expect(runAnswerCheck('The answer is 42.', 'not_found', [])).toBe('FAIL')
  })
})

describe('checkCitationRanges', () => {
  it('does not reward an answer that contains no explicit citations', () => {
    expect(checkCitationRanges('No citation here.', 3)).toBe('N/A')
  })

  it('accepts one or more in-range chunk citations', () => {
    expect(checkCitationRanges('Grounded (Chunk 1) and (chunk 3).', 3)).toBe('PASS')
  })

  it('fails citations outside the retrieved range or with no retrieved chunks', () => {
    expect(checkCitationRanges('See (Chunk 4).', 3)).toBe('FAIL')
    expect(checkCitationRanges('See (Chunk 1).', 0)).toBe('FAIL')
  })
})
