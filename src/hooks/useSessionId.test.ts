import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestGuestSessionToken } from './useSessionId'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('requestGuestSessionToken', () => {
  it('sends the legacy UUID and returns the signed token from the session API', async () => {
    const token = 'v1.payload.signature'
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('x-session-id')).toBe('d6f3027d-c513-4fe8-8e4d-85c3f71a9729')
      return new Response(JSON.stringify({ success: true, data: { session_id: token } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(requestGuestSessionToken('d6f3027d-c513-4fe8-8e4d-85c3f71a9729')).resolves.toBe(token)
    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('surfaces an actionable failure when the session API cannot issue a token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      success: false,
      error: 'Guest session service unavailable',
    }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })))

    await expect(requestGuestSessionToken('d6f3027d-c513-4fe8-8e4d-85c3f71a9729'))
      .rejects.toThrow('Guest session service unavailable')
  })
})
