import { NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { feedbackRequestSchema, formatZodError } from '@/lib/validation'
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response'
import { chatRatelimit, safeLimit, getClientIp } from '@/lib/ratelimit'
import { logger } from '@/lib/logger'

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json()

    const parseResult = feedbackRequestSchema.safeParse(rawBody)
    if (!parseResult.success) {
      return apiError('VALIDATION_ERROR', formatZodError(parseResult.error))
    }
    const { session_id, rating, question, answer, sourcesCount } = parseResult.data

    const { success: allowed } = await safeLimit(chatRatelimit, getClientIp(req))
    if (!allowed) {
      return apiError('RATE_LIMITED', 'Too many requests. Please wait a minute.')
    }

    const { error } = await supabaseAdmin.from('feedback').insert({
      session_id,
      rating,
      question,
      answer,
      sources_count: sourcesCount,
    })

    if (error) {
      logger.error('feedback', 'Insert failed', { error: error.message })
      return apiError('UPSTREAM_ERROR', 'Could not save feedback')
    }

    return apiSuccess({ saved: true })
  } catch (err) {
    return handleApiError(err, 'feedback')
  }
}