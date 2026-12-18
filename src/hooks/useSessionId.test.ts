import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  bootstrapGuestSession,
  describeGuestSessionError,
  isStoredGuestSessionIdValid,
  readOrCreateId,
  requestGuestSessionToken,
} from './useSessionId'

afterEach(() => {
  vi.unstubAllGlobals()
})

function mockStorage() {
  const values = new Map<string, string>()
  const storage = {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
    removeItem: vi.fn((key: string) => { values.delete(key) }),
  }
  vi.stubGlobal('localStorage', storage)
  return { storage, values }
}

function tokenResponse(token = 'v1.payload.signature') {
  return new Response(JSON.stringify({ success: true, data: { session_id: token } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

describe('guest session identifiers', () => {
  it('accepts legacy UUIDs and signed-token-shaped values only', () => {
    expect(isStoredGuestSessionIdValid('d6f3027d-c513-4fe8-8e4d-85c3f71a9729')).toBe(true)
    expect(isStoredGuestSessionIdValid('v1.payload.signature')).toBe(true)
    expect(isStoredGuestSessionIdValid('guest-session')).toBe(false)
    expect(isStoredGuestSessionIdValid(null)).toBe(false)
  })

  it('replaces an obsolete saved local-storage value with a new UUID', () => {
    const { storage, values } = mockStorage()
    values.set('askmydocs_session_id', 'old-browser-session')

    const id = readOrCreateId()

    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    expect(storage.removeItem).toHaveBeenCalledWith('askmydocs_session_id')
    expect(values.get('askmydocs_session_id')).toBe(id)
  })
})

describe('requestGuestSessionToken', () => {
  it('sends the legacy UUID without HTTP caching and returns the signed token', async () => {
    const token = 'v1.payload.signature'
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('x-session-id')).toBe('d6f3027d-c513-4fe8-8e4d-85c3f71a9729')
      expect(init?.cache).toBe('no-store')
      expect(init?.credentials).toBe('same-origin')
      return tokenResponse(token)
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(requestGuestSessionToken('d6f3027d-c513-4fe8-8e4d-85c3f71a9729')).resolves.toBe(token)
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('surfaces an actionable failure when the session API cannot issue a token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      success: false,
      error: 'Guest session service unavailable',
      code: 'UPSTREAM_ERROR',
    }), {
      status: 502,
      headers: { 'content-type': 'application/json' },
    })))

    await expect(requestGuestSessionToken('d6f3027d-c513-4fe8-8e4d-85c3f71a9729'))
      .rejects.toThrow('Guest session service unavailable')
  })

  it('replaces a server-rejected saved token once and persists the fresh signed token', async () => {
    const { storage, values } = mockStorage()
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        success: false,
        error: 'A valid guest session is required.',
        code: 'VALIDATION_ERROR',
      }), { status: 400, headers: { 'content-type': 'application/json' } }))
      .mockResolvedValueOnce(tokenResponse())
    vi.stubGlobal('fetch', fetchMock)
    values.set('askmydocs_session_id', 'v1.stale.signature')

    await expect(bootstrapGuestSession('v1.stale.signature')).resolves.toBe('v1.payload.signature')

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const retryHeaders = new Headers(fetchMock.mock.calls[1][1]?.headers)
    expect(retryHeaders.get('x-session-id')).toMatch(/^[0-9a-f-]{36}$/i)
    expect(storage.setItem).toHaveBeenLastCalledWith('askmydocs_session_id', 'v1.payload.signature')
  })
})

describe('describeGuestSessionError', () => {
  it('explains timeouts and connection failures in user-friendly language', () => {
    const timeout = new Error('aborted')
    timeout.name = 'AbortError'
    expect(describeGuestSessionError(timeout)).toMatch(/timed out/i)
    expect(describeGuestSessionError(new TypeError('Failed to fetch'))).toMatch(/connection or browser privacy extensions/i)
  })
})
