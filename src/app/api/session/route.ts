import { NextRequest } from 'next/server'
import { createGuestSessionToken, verifyGuestSessionToken } from '@/lib/guest-session'
import { sessionIdSchema } from '@/lib/validation'
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response'

const COOKIE_NAME = 'askmydocs_guest_session'
const SESSION_CACHE_POLICY = 'private, no-store, max-age=0, must-revalidate'

export async function GET(req: NextRequest) {
  try {
    const requested = req.headers.get('x-session-id')
    const existing = verifyGuestSessionToken(requested)
    const legacy = sessionIdSchema.safeParse(requested)
    const scope = existing ?? (legacy.success ? legacy.data : null)
    if (!scope) {
      const response = apiError('VALIDATION_ERROR', 'A valid guest session is required.')
      response.headers.set('Cache-Control', SESSION_CACHE_POLICY)
      return response
    }

    const token = existing ? requested! : createGuestSessionToken(scope)
    const response = apiSuccess({ session_id: token })
    response.headers.set('Cache-Control', SESSION_CACHE_POLICY)
    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 14,
    })
    return response
  } catch (err) {
    const response = handleApiError(err, 'session.GET')
    response.headers.set('Cache-Control', SESSION_CACHE_POLICY)
    return response
  }
}
