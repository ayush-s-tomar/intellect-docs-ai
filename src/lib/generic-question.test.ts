import { describe, expect, it } from 'vitest'
import { isBroadDocumentQuestion } from './generic-question'

describe('isBroadDocumentQuestion', () => {
  it('matches broad document questions', () => {
    expect(isBroadDocumentQuestion('What is this document about?')).toBe(true)
    expect(isBroadDocumentQuestion('Summarize the key points')).toBe(true)
    expect(isBroadDocumentQuestion('Give me an overview')).toBe(true)
    expect(isBroadDocumentQuestion('What is the main topic?')).toBe(true)
  })

  it('does not match specific questions', () => {
    expect(isBroadDocumentQuestion('How many days of paid leave do I get?')).toBe(false)
  })
})
