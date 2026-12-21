import { describe, expect, it } from 'vitest'
import { lowMatchLabel } from './similarity'

describe('lowMatchLabel', () => {
  it('labels percentages below 20 percent as low match', () => {
    expect(lowMatchLabel(19)).toBe('low match')
    expect(lowMatchLabel(0)).toBe('low match')
  })

  it('does not label 20 percent or stronger matches', () => {
    expect(lowMatchLabel(20)).toBeNull()
    expect(lowMatchLabel(83)).toBeNull()
    expect(lowMatchLabel(null)).toBeNull()
  })
})
