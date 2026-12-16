import { resolveOwnerScope } from '@/lib/supabase/server'
import { NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { documentsDeleteActionSchema, documentsRenameSchema } from '@/lib/validation'
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response'
import { logger } from '@/lib/logger'

export async function GET(req: NextRequest) {
  try {
    const ownerScope = await resolveOwnerScope(req.headers.get('x-session-id'))
    if (!ownerScope) return apiSuccess([])

    const { data, error } = await supabaseAdmin
      .from('documents')
      .select('id, name, created_at, summary, size_bytes, chunks(count)')
      .eq('session_id', ownerScope)
      .order('created_at', { ascending: false })

    if (error) {
      logger.error('documents', 'Fetch failed', { error: error.message })
      return apiError('UPSTREAM_ERROR', 'Failed to fetch documents')
    }

    const normalized = (data || []).map(doc => {
      const { chunks, ...document } = doc
      return { ...document, id: String(document.id), chunk_count: chunks?.[0]?.count ?? 0 }
    })
    return apiSuccess(normalized)
  } catch (err) {
    return handleApiError(err, 'documents.GET')
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ownerScope = await resolveOwnerScope(req.headers.get('x-session-id'))
    if (!ownerScope) return apiError('UNAUTHORIZED', 'Sign in again to access this workspace.')

    const parsed = documentsRenameSchema.safeParse(await req.json())
    if (!parsed.success) return apiError('VALIDATION_ERROR', 'Provide a valid document id and name.')

    const { id, name } = parsed.data
    const { data, error } = await supabaseAdmin
      .from('documents').update({ name }).eq('id', id).eq('session_id', ownerScope)
      .select('id, name').maybeSingle()
    if (error) {
      logger.error('documents', 'Rename failed', { error: error.message, documentId: id })
      return apiError('UPSTREAM_ERROR', 'Failed to rename document')
    }
    if (!data) return apiError('NOT_FOUND', 'Document not found')
    logger.info('documents', 'Document renamed', { documentId: id })
    return apiSuccess({ id: String(data.id), name: data.name })
  } catch (err) {
    return handleApiError(err, 'documents.PATCH')
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const parsed = documentsDeleteActionSchema.safeParse(await req.json())
    if (!parsed.success) return apiError('VALIDATION_ERROR', 'A valid document id or guest clear request is required')

    const ownerScope = await resolveOwnerScope(req.headers.get('x-session-id'))
    if (!ownerScope) return apiError('UNAUTHORIZED', 'Sign in again to access this workspace.')

    if ('clear_workspace' in parsed.data) {
      // Bulk erasure is deliberately unavailable for verified account scopes.
      if (ownerScope.startsWith('account:')) {
        return apiError('VALIDATION_ERROR', 'Bulk clear is available only for guest workspaces. Delete account documents individually.')
      }
      const { error: feedbackError } = await supabaseAdmin.from('feedback').delete().eq('session_id', ownerScope)
      if (feedbackError) {
        logger.error('documents', 'Guest feedback clear failed', { error: feedbackError.message })
        return apiError('UPSTREAM_ERROR', 'Could not clear the guest workspace. Please retry.')
      }
      const { error: chunksError } = await supabaseAdmin.from('chunks').delete().eq('session_id', ownerScope)
      if (chunksError) {
        logger.error('documents', 'Guest chunks clear failed', { error: chunksError.message })
        return apiError('UPSTREAM_ERROR', 'Could not clear the guest workspace. Please retry.')
      }
      const { error: documentsError } = await supabaseAdmin.from('documents').delete().eq('session_id', ownerScope)
      if (documentsError) {
        logger.error('documents', 'Guest documents clear failed', { error: documentsError.message })
        return apiError('UPSTREAM_ERROR', 'Could not clear the guest workspace. Please retry.')
      }
      logger.info('documents', 'Guest workspace cleared')
      return apiSuccess({ cleared: true })
    }

    const session = ownerScope
    const documentId = parsed.data.id
    const { data: owned, error: lookupError } = await supabaseAdmin
      .from('documents').select('id').eq('id', documentId).eq('session_id', session).maybeSingle()
    if (lookupError) {
      logger.error('documents', 'Delete lookup failed', { error: lookupError.message, documentId })
      return apiError('UPSTREAM_ERROR', 'Failed to delete document')
    }
    if (!owned) return apiError('NOT_FOUND', 'Document not found')

    const { error: chunksError } = await supabaseAdmin
      .from('chunks').delete().eq('document_id', documentId).eq('session_id', session)
    if (chunksError) {
      logger.error('documents', 'Chunk delete failed', { error: chunksError.message, documentId })
      return apiError('UPSTREAM_ERROR', 'Failed to delete document')
    }
    const { error: docError } = await supabaseAdmin
      .from('documents').delete().eq('id', documentId).eq('session_id', session)
    if (docError) {
      logger.error('documents', 'Document delete failed', { error: docError.message, documentId })
      return apiError('UPSTREAM_ERROR', 'Failed to delete document')
    }
    logger.info('documents', 'Document deleted', { documentId })
    return apiSuccess({ deleted: true })
  } catch (err) {
    return handleApiError(err, 'documents.DELETE')
  }
}
