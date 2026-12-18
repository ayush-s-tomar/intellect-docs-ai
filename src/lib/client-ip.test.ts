import { describe, it, expect } from 'vitest'
import { getClientIp } from './client-ip'

const req = (headers: Record<string, string>) => new Request('https://example.test', { headers })

describe('getClientIp', () => {
  it('prefers the Vercel header', () => {
    expect(getClientIp(req({ 'x-vercel-forwarded-for': '1.1.1.1', 'x-real-ip': '2.2.2.2', 'x-forwarded-for': '3.3.3.3' }))).toBe('1.1.1.1')
  })

  it('falls back to x-real-ip, then the first x-forwarded-for entry', () => {
    expect(getClientIp(req({ 'x-real-ip': '2.2.2.2', 'x-forwarded-for': '3.3.3.3' }))).toBe('2.2.2.2')
    expect(getClientIp(req({ 'x-forwarded-for': '3.3.3.3, 4.4.4.4, 5.5.5.5' }))).toBe('3.3.3.3')
  })

  it('uses a local placeholder when no header is present', () => {
    expect(getClientIp(req({}))).toBe('127.0.0.1')
  })
})
