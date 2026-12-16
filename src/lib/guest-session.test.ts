import { beforeAll, describe, expect, it, vi } from 'vitest'

let createGuestSessionToken: typeof import('./guest-session').createGuestSessionToken
let verifyGuestSessionToken: typeof import('./guest-session').verifyGuestSessionToken

beforeAll(async () => {
  vi.stubEnv('GROQ_API_KEY', 'test')
  vi.stubEnv('COHERE_API_KEY', 'test')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://test.supabase.co')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test')
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://test.upstash.io')
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test')
  vi.stubEnv('GUEST_SESSION_SECRET', 'test-secret-that-is-at-least-32-characters-long')
  const guestSession = await import('./guest-session')
  createGuestSessionToken = guestSession.createGuestSessionToken
  verifyGuestSessionToken = guestSession.verifyGuestSessionToken
})

describe('guest session tokens', () => {
  const scope = '11111111-1111-4111-8111-111111111111'

  it('round-trips a valid guest scope', () => {
    const token = createGuestSessionToken(scope)
    expect(token).toMatch(/^v1\./)
    expect(verifyGuestSessionToken(token)).toBe(scope)
  })

  it('rejects a modified scope or signature', () => {
    const token = createGuestSessionToken(scope)
    const [version, encoded, signature] = token.split('.')
    expect(verifyGuestSessionToken(`${version}.${encoded}.tampered`)).toBeNull()
    const modifiedEncoded = `${encoded[0] === 'A' ? 'B' : 'A'}${encoded.slice(1)}`
    expect(verifyGuestSessionToken(`${version}.${modifiedEncoded}.${signature}`)).toBeNull()
  })

  it('rejects malformed and non-UUID scopes', () => {
    expect(() => createGuestSessionToken('not-a-uuid')).toThrow()
    expect(verifyGuestSessionToken('v1.not-a-token.signature')).toBeNull()
    expect(verifyGuestSessionToken(null)).toBeNull()
  })
})
