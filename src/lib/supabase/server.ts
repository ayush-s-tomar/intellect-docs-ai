import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { env } from '@/lib/env'
import { verifyGuestSessionToken } from '@/lib/guest-session'

const GUEST_SESSION_COOKIE = 'askmydocs_guest_session'

export function authConfigured(): boolean {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
}

export async function createSupabaseServerClient() {
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!key) return null

  const cookieStore = await cookies()
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // A Server Component cannot write cookies. The Next.js proxy refreshes them.
        }
      },
    },
  })
}

export async function getAuthenticatedAccountScope(): Promise<string | null> {
  const supabase = await createSupabaseServerClient()
  if (!supabase) return null
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) return null
  return `account:${data.user.id}`
}

export async function resolveOwnerScope(candidate: unknown): Promise<string | null> {
  const accountScope = await getAuthenticatedAccountScope()
  if (accountScope) return accountScope

  const verifiedScope = verifyGuestSessionToken(candidate)
  if (!verifiedScope) return null
  const cookieStore = await cookies()
  if (cookieStore.get(GUEST_SESSION_COOKIE)?.value !== candidate) return null
  return verifiedScope
}
