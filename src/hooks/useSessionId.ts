'use client'

import { useEffect, useState } from 'react'
import { getBrowserSupabase } from '@/lib/supabase/browser'

const STORAGE_KEY = 'askmydocs_session_id'
let memoryId: string | null = null

function readOrCreateId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_KEY)
    if (existing) return existing
    const id = crypto.randomUUID()
    localStorage.setItem(STORAGE_KEY, id)
    return id
  } catch {
    if (!memoryId) memoryId = crypto.randomUUID()
    return memoryId
  }
}

async function bootstrapGuestSession(legacyId: string): Promise<string> {
  const response = await fetch('/api/session', { headers: { 'x-session-id': legacyId } })
  const body = await response.json() as { data?: { session_id?: string } }
  if (!response.ok || !body.data?.session_id) throw new Error('Guest session bootstrap failed')
  try {
    localStorage.setItem(STORAGE_KEY, body.data.session_id)
  } catch {
    // The server also sets an HTTP-only cookie; keep this tab usable when
    // browser storage is blocked, even though the guest ID cannot persist.
  }
  return body.data.session_id
}

export function useSessionId(): string {
  const [scope, setScope] = useState('')

  useEffect(() => {
    let active = true
    const legacyGuestScope = readOrCreateId()
    const supabase = getBrowserSupabase()

    if (!supabase) {
      void bootstrapGuestSession(legacyGuestScope)
        .then(token => { if (active) setScope(token) })
        .catch(error => console.error('Could not initialize guest session:', error))
      return () => { active = false }
    }

    const applyUser = async (userId: string | null) => {
      if (!userId) {
        try {
          const guestToken = await bootstrapGuestSession(legacyGuestScope)
          if (active) setScope(guestToken)
        } catch (error) {
          console.error('Could not initialize guest session:', error)
        }
        return
      }

      // Move this browser's guest documents into the verified account namespace.
      // The endpoint verifies the auth cookie; the header alone grants no access.
      try {
        await fetch('/api/auth/claim', {
          method: 'POST',
          headers: { 'x-session-id': legacyGuestScope },
        })
      } catch (error) {
        console.error('Could not link this guest session to the account:', error)
      }
      if (active) setScope(`account:${userId}`)
    }

    void supabase.auth.getUser().then(({ data }) => applyUser(data.user?.id ?? null))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      void applyUser(session?.user.id ?? null)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  return scope
}
