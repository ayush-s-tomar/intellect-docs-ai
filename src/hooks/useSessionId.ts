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

export function useSessionId(): string {
  const [scope, setScope] = useState('')

  useEffect(() => {
    let active = true
    const guestScope = readOrCreateId()
    const supabase = getBrowserSupabase()

    if (!supabase) {
      void Promise.resolve().then(() => { if (active) setScope(guestScope) })
      return () => { active = false }
    }

    const applyUser = async (userId: string | null) => {
      if (!userId) {
        if (active) setScope(guestScope)
        return
      }

      // Move this browser's guest documents into the verified account namespace.
      // The endpoint verifies the auth cookie; the header alone grants no access.
      try {
        await fetch('/api/auth/claim', {
          method: 'POST',
          headers: { 'x-session-id': guestScope },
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
