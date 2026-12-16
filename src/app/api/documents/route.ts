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
      const { error } = await supabaseAdmin.rpc('clear_guest_workspace', { p_session_id: ownerScope })
      if (error) {
        logger.error('documents', 'Guest workspace clear failed', { error: error.message })
        return apiError('UPSTREAM_ERROR', 'Could not clear the guest workspace. Please retry.')
      }
      logger.info('documents', 'Guest workspace cleared')
      return apiSuccess({ cleared: true })
    }

    const documentId = parsed.data.id
    const { data: deleted, error } = await supabaseAdmin.rpc('delete_owned_document', {
      p_document_id: documentId,
      p_session_id: ownerScope,
    })
    if (error) {
      logger.error('documents', 'Atomic document delete failed', { error: error.message, documentId })
      return apiError('UPSTREAM_ERROR', 'Failed to delete document')
    }
    if (!deleted) return apiError('NOT_FOUND', 'Document not found')
    logger.info('documents', 'Document deleted', { documentId })
    return apiSuccess({ deleted: true })
  } catch (err) {
    return handleApiError(err, 'documents.DELETE')
  }
}
