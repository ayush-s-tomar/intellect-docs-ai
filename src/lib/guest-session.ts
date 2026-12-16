import { createHmac, timingSafeEqual } from 'node:crypto'
import { env } from '@/lib/env'
import { sessionIdSchema } from '@/lib/validation'

const TOKEN_VERSION = 'v1'

function encode(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url')
}

function signatureFor(scope: string): string {
  return createHmac('sha256', env.GUEST_SESSION_SECRET)
    .update(`${TOKEN_VERSION}.${scope}`)
    .digest('base64url')
}

export function createGuestSessionToken(scope: string): string {
  const parsed = sessionIdSchema.parse(scope)
  return `${TOKEN_VERSION}.${encode(parsed)}.${signatureFor(parsed)}`
}

export function verifyGuestSessionToken(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const [version, encodedScope, signature] = value.split('.')
  if (version !== TOKEN_VERSION || !encodedScope || !signature) return null

  let scope: string
  try {
    scope = Buffer.from(encodedScope, 'base64url').toString('utf8')
  } catch {
    return null
  }
  if (!sessionIdSchema.safeParse(scope).success) return null

  const expected = signatureFor(scope)
  const actualBuffer = Buffer.from(signature)
  const expectedBuffer = Buffer.from(expected)
  if (actualBuffer.length !== expectedBuffer.length) return null
  if (!timingSafeEqual(actualBuffer, expectedBuffer)) return null
  return scope
}

export function isGuestSessionToken(value: unknown): value is string {
  return verifyGuestSessionToken(value) !== null
}
