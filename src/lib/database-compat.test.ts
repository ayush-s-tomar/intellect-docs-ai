import { describe, expect, it } from 'vitest'
import { isMissingRpcFunction } from './database-compat'

describe('isMissingRpcFunction', () => {
  it('recognizes a missing function or stale PostgREST schema cache', () => {
    expect(isMissingRpcFunction({ code: 'PGRST202' })).toBe(true)
    expect(isMissingRpcFunction({ code: '42883' })).toBe(true)
  })

  it('does not treat other database failures as a missing RPC', () => {
    expect(isMissingRpcFunction({ code: '42501' })).toBe(false)
    expect(isMissingRpcFunction({ code: 'XX000' })).toBe(false)
    expect(isMissingRpcFunction(null)).toBe(false)
  })
})
