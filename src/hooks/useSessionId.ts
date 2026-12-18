'use client'

import { useCallback, useEffect, useState } from 'react'
import { getBrowserSupabase } from '@/lib/supabase/browser'

const STORAGE_KEY = 'askmydocs_session_id'
const BOOTSTRAP_TIMEOUT_MS = 12_000
let memoryId: string | null = null

function createLegacyId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function readOrCreateId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY)
    if (existing) return existing
    const id = createLegacyId()
    localStorage.setItem(STORAGE_KEY, id)
    return id
  } catch {
    if (!memoryId) memoryId = createLegacyId()
    return memoryId
  }
}

export async function requestGuestSessionToken(legacyId: string): Promise<string> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), BOOTSTRAP_TIMEOUT_MS)
  try {
    const response = await fetch('/api/session', {
      headers: { 'x-session-id': legacyId },
      signal: controller.signal,
    })
    const body = await response.json().catch(() => null) as {
      data?: { session_id?: string }
      error?: string
    } | null
    if (!response.ok || !body?.data?.session_id) {
      throw new Error(body?.error || `Guest session setup failed (${response.status}).`)
    }
    return body.data.session_id
  } finally {
    clearTimeout(timeout)
  }
}

async function bootstrapGuestSession(legacyId: string): Promise<string> {
  const token = await requestGuestSessionToken(legacyId)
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
  retrySession: () => void
} {
  const [sessionId, setSessionId] = useState('')
  const [sessionError, setSessionError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const retrySession = useCallback(() => {
    setSessionId('')
    setSessionError(false)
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
          }
        })
        .catch(error => {
          console.error('Could not initialize guest session:', error)
          if (active && !authenticatedUserId) setSessionError(true)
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

  return { sessionId, sessionError, retrySession }
}
