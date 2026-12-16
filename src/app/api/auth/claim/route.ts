import { NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response'
import { sessionIdSchema } from '@/lib/validation'
import { verifyGuestSessionToken } from '@/lib/guest-session'
import { getAuthenticatedAccountScope } from '@/lib/supabase/server'
import { logger } from '@/lib/logger'

export async function POST(req: NextRequest) {
  try {
    const accountScope = await getAuthenticatedAccountScope()
    if (!accountScope) return apiError('UNAUTHORIZED', 'Sign in before linking a guest workspace.')

    const guestScope = req.headers.get('x-session-id')
    const signedScope = verifyGuestSessionToken(guestScope)
    const parsedGuestScope = signedScope
      ? { success: true as const, data: signedScope }
      : sessionIdSchema.safeParse(guestScope)
    if (!parsedGuestScope.success) return apiError('VALIDATION_ERROR', 'A valid guest session is required.')

    const { error } = await supabaseAdmin.rpc('claim_guest_session', {
      p_guest_session_id: parsedGuestScope.data,
      p_account_scope: accountScope,
    })
    if (error) {
      logger.error('auth.claim', 'Guest workspace claim failed', { error: error.message })
      return apiError('UPSTREAM_ERROR', 'Could not link this guest workspace. Please try again.')
    }

    return apiSuccess({ linked: true })
  } catch (err) {
    return handleApiError(err, 'auth.claim')
  }
}
