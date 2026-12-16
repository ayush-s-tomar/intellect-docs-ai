import { NextRequest } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response'
import { logger } from '@/lib/logger'
import { RETENTION } from '@/lib/config'
import { expiryCutoff } from '@/lib/retention'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const BATCH = 200
const MAX_BATCHES_PER_RUN = 20

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  // Fail closed: without a configured secret nobody can run the cleanup.
  if (!secret) return false
  const given = req.headers.get('authorization') ?? ''
  const expected = `Bearer ${secret}`
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

// Vercel Cron calls this with GET and "Authorization: Bearer <CRON_SECRET>".
export async function GET(req: NextRequest) {
  try {
    if (!authorized(req)) {
      return apiError('VALIDATION_ERROR', 'Unauthorized')
    }

    const cutoff = expiryCutoff(new Date(), RETENTION.DAYS).toISOString()
    const feedbackCutoff = expiryCutoff(new Date(), RETENTION.FEEDBACK_DAYS).toISOString()

    // Feedback holds question and answer text, so it expires independently of documents.
    const { data: oldFeedback, error: feedbackError } = await supabaseAdmin
      .from('feedback')
      .delete()
      .lt('created_at', feedbackCutoff)
      .not('session_id', 'like', 'account:%')
      .select('id')

    if (feedbackError) {
      logger.error('cleanup', 'Feedback delete failed', { error: feedbackError.message })
    }
    const feedbackDeleted = oldFeedback?.length ?? 0

    let deleted = 0
    let batches = 0

    while (batches < MAX_BATCHES_PER_RUN) {
      const { data: expired, error: selectError } = await supabaseAdmin
        .from('documents')
        .select('id')
        .lt('created_at', cutoff)
        .not('session_id', 'like', 'account:%')
        .limit(BATCH)

      if (selectError) {
        logger.error('cleanup', 'Select failed', { error: selectError.message, deleted })
        return apiError('UPSTREAM_ERROR', 'Cleanup failed')
      }

      const ids = (expired ?? []).map(d => d.id)
      if (ids.length === 0) break

      // Chunks first, so nothing is orphaned even without ON DELETE CASCADE.
      const { error: chunkError } = await supabaseAdmin.from('chunks').delete().in('document_id', ids)
      if (chunkError) {
        logger.error('cleanup', 'Chunk delete failed', { error: chunkError.message, batch: batches })
        return apiError('UPSTREAM_ERROR', 'Cleanup failed')
      }

      const { error: docError } = await supabaseAdmin.from('documents').delete().in('id', ids)
      if (docError) {
        logger.error('cleanup', 'Document delete failed', { error: docError.message, batch: batches })
        return apiError('UPSTREAM_ERROR', 'Cleanup failed')
      }

      deleted += ids.length
      batches += 1
    }

    const backlogMayRemain = batches === MAX_BATCHES_PER_RUN
    logger.info('cleanup', 'Expired data cleanup completed', {
      deleted, feedbackDeleted, cutoff, batches, backlogMayRemain,
    })
    return apiSuccess({ deleted, feedbackDeleted, cutoff, backlogMayRemain })
  } catch (err) {
    return handleApiError(err, 'cleanup')
  }
}
