'use client'

import { useCallback, useEffect, useState } from 'react'
import { getBrowserSupabase } from '@/lib/supabase/browser'

const STORAGE_KEY = 'askmydocs_session_id'
const BOOTSTRAP_TIMEOUT_MS = 12_000
const LEGACY_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SIGNED_TOKEN_PATTERN = /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
let memoryId: string | null = null

export function isStoredGuestSessionIdValid(value: string | null): value is string {
  return Boolean(value && (LEGACY_ID_PATTERN.test(value) || SIGNED_TOKEN_PATTERN.test(value)))
}

function createLegacyId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function readOrCreateId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY)
    if (isStoredGuestSessionIdValid(existing)) return existing
    if (existing) localStorage.removeItem(STORAGE_KEY)
    const id = createLegacyId()
    localStorage.setItem(STORAGE_KEY, id)
    return id
  } catch {
    if (!memoryId) memoryId = createLegacyId()
    return memoryId
  }
}

class InvalidGuestSessionScopeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidGuestSessionScopeError'
  }
}

export function describeGuestSessionError(error: unknown): string {
  if (error instanceof Error && error.name === 'AbortError') {
    return 'Workspace setup timed out. Check your connection, then retry.'
  }
  if (error instanceof TypeError) {
    return 'Could not reach the session service. Check your connection or browser privacy extensions, then retry.'
  }
  if (error instanceof Error) return error.message
  return 'An unexpected session setup error occurred. Please retry.'
}

export async function requestGuestSessionToken(legacyId: string): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), BOOTSTRAP_TIMEOUT_MS)
  try {
    const response = await fetch('/api/session', {
      headers: { 'x-session-id': legacyId },
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'same-origin',
    })
    const body = await response.json().catch(() => null) as {
      data?: { session_id?: string }
      error?: string
      code?: string
    } | null
    if (body?.code === 'VALIDATION_ERROR') {
      throw new InvalidGuestSessionScopeError(body.error || 'Saved guest session is invalid.')
    }
    if (!response.ok || !body?.data?.session_id) {
      throw new Error(body?.error || `Guest session setup failed (${response.status}).`)
    }
    return body.data.session_id
  } finally {
    clearTimeout(timeout)
  }
}

export async function bootstrapGuestSession(legacyId: string): Promise<string> {
  let token: string
  try {
    token = await requestGuestSessionToken(legacyId)
  } catch (error) {
    // A damaged or obsolete saved token must not leave this browser stuck on
    // the same failing identifier after every retry. Re-scope once, only when
    // the API explicitly rejects the saved guest scope as invalid.
    if (!(error instanceof InvalidGuestSessionScopeError)) throw error
    const freshId = createLegacyId()
    try {
      localStorage.setItem(STORAGE_KEY, freshId)
    } catch {
      // The server-issued token is still usable for the current tab.
    }
    token = await requestGuestSessionToken(freshId)
  }

  try {
    localStorage.setItem(STORAGE_KEY, token)
  } catch {
    // The server also sets an HTTP-only cookie; keep this tab usable when
    // browser storage is blocked, even though the guest ID cannot persist.
  }
  return token
}

export function useSessionId(): {
  sessionId: string
  sessionError: boolean
  sessionErrorMessage: string
  retrySession: () => void
} {
  const [sessionId, setSessionId] = useState('')
  const [sessionError, setSessionError] = useState(false)
  const [sessionErrorMessage, setSessionErrorMessage] = useState('')
  const [attempt, setAttempt] = useState(0)

  const retrySession = useCallback(() => {
    setSessionId('')
    setSessionError(false)
    setSessionErrorMessage('')
    setAttempt(value => value + 1)
  }, [])

  useEffect(() => {
    let active = true
    let authenticatedUserId: string | null | undefined
    let authEventReceived = false
    let guestBootstrap: Promise<string> | null = null
    const legacyGuestScope = readOrCreateId()
    const getGuestSession = () => guestBootstrap ??= bootstrapGuestSession(legacyGuestScope)

    const setGuestScope = () => {
      void getGuestSession()
        .then(token => {
          if (active && !authenticatedUserId) {
            setSessionId(token)
            setSessionError(false)
            setSessionErrorMessage('')
          }
        })
        .catch(error => {
          const message = describeGuestSessionError(error)
          console.error('Could not initialize guest session:', error)
          if (active && !authenticatedUserId) {
            setSessionError(true)
            setSessionErrorMessage(message)
          }
        })
    }

    // Start guest setup immediately. A slow or blocked Supabase auth request
    // must not prevent the private guest workspace from becoming usable.
    setGuestScope()

    let supabase = null
    try {
      supabase = getBrowserSupabase()
    } catch (error) {
      console.error('Could not initialize optional account auth:', error)
    }

    if (!supabase) return () => { active = false }

    const applyUser = async (userId: string | null) => {
      authenticatedUserId = userId
      if (!userId) {
        setGuestScope()
        return
      }

      // Move this browser's guest documents into the verified account namespace.
      // The endpoint verifies the auth cookie; the header alone grants no access.
      try {
        await getGuestSession()
        const response = await fetch('/api/auth/claim', {
          method: 'POST',
          headers: { 'x-session-id': legacyGuestScope },
        })
        if (!response.ok) {
          console.error('Could not link this guest session to the account:', response.status)
        }
      } catch (error) {
        console.error('Could not link this guest session to the account:', error)
      }
      if (active) {
        setSessionId(`account:${userId}`)
        setSessionError(false)
        setSessionErrorMessage('')
      }
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventReceived = true
      void applyUser(session?.user.id ?? null)
    })

    void supabase.auth.getUser()
      .then(({ data }) => {
        if (!authEventReceived) void applyUser(data.user?.id ?? null)
      })
      .catch(error => {
        console.error('Could not check optional account auth; continuing as guest:', error)
        if (!authEventReceived) {
          authenticatedUserId = null
          setGuestScope()
        }
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [attempt])

  return { sessionId, sessionError, sessionErrorMessage, retrySession }
}
