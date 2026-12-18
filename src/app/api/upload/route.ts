import { resolveOwnerScope } from '@/lib/supabase/server'
import { NextRequest } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { embedBatch } from '@/lib/embeddings'
import { chunkText } from '@/lib/chunker'
import { uploadRatelimit, safeLimit, getClientIp } from '@/lib/ratelimit'
import { uploadFieldsSchema } from '@/lib/validation'
import { env } from '@/lib/env'
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response'
import { logger } from '@/lib/logger'
import { UPLOAD, RATE_LIMIT } from '@/lib/config'
import { exceedsUploadRequestLimit } from '@/lib/upload-size'
import { isMissingRpcFunction } from '@/lib/database-compat'
import { isGroqDailyLimitError } from '@/lib/groq-errors'
import Groq from 'groq-sdk'

const groq = new Groq({ apiKey: env.GROQ_API_KEY })

const EMBEDDING_BATCH_SIZE = 96
const INSERT_BATCH_SIZE = 96

async function generateSummary(chunks: string[]): Promise<string> {
  try {
    const preview = chunks.slice(0, 3).join('\n\n').slice(0, 1500)

    const completion = await groq.chat.completions.create({
      model: 'openai/gpt-oss-20b',
      temperature: 0.3,
      max_tokens: 200,
      reasoning_effort: 'low',
      messages: [
        {
          role: 'system',
          content: 'Summarize the following document content in exactly 2 sentences. Be concise and factual.',
        },
        { role: 'user', content: preview },
      ],
    })

    return completion.choices[0]?.message?.content?.trim() || ''
  } catch (err) {
    // The upload still succeeds without a summary. When the daily token limit is
    // the cause, say so, because it also explains why chat is unavailable.
    logger.warn('upload', 'Summary generation failed', {
      error: err instanceof Error ? err.message : 'unknown',
      dailyLimit: isGroqDailyLimitError(err),
    })
    return ''
  }
}

export async function POST(req: NextRequest) {
  let docId: string | number | null = null

  try {
    if (exceedsUploadRequestLimit(
      req.headers.get('content-length'),
      UPLOAD.MAX_FILE_SIZE_BYTES,
      UPLOAD.MAX_MULTIPART_OVERHEAD_BYTES
    )) {
      return apiError('VALIDATION_ERROR', 'Upload request is too large. Maximum file size is 5 MB.')
    }

    const formData = await req.formData()
    const file = formData.get('file')
    const rawSessionId = formData.get('session_id')
    const rawOriginalSize = formData.get('original_size_bytes')

    if (!(file instanceof File)) {
      return apiError('VALIDATION_ERROR', 'No file uploaded')
    }

    const parseResult = uploadFieldsSchema.safeParse({ session_id: rawSessionId })
    if (!parseResult.success) {
      return apiError('VALIDATION_ERROR', 'No session ID provided')
    }
    const ownerScope = await resolveOwnerScope(parseResult.data.session_id)
    if (!ownerScope) return apiError('UNAUTHORIZED', 'Sign in again to access this account workspace.')
    const sessionId = ownerScope

    // Fails open if Redis is down (logged inside safeLimit).
    const { success } = await safeLimit(uploadRatelimit, getClientIp(req))
    if (!success) {
      return apiError(
        'RATE_LIMITED',
        `Upload limit reached. You can upload up to ${RATE_LIMIT.UPLOAD.MAX_REQUESTS} documents per hour.`
      )
    }

    // The browser also checks these, but the server must not trust the client.
    if (file.size > UPLOAD.MAX_FILE_SIZE_BYTES) {
      return apiError(
        'VALIDATION_ERROR',
        `File too large. Maximum size is ${UPLOAD.MAX_FILE_SIZE_BYTES / 1024 / 1024}MB.`
      )
    }

    const claimedOriginalSize = typeof rawOriginalSize === 'string' ? Number(rawOriginalSize) : NaN
    const sizeBytes = Number.isSafeInteger(claimedOriginalSize)
      && claimedOriginalSize >= 0
      && claimedOriginalSize <= UPLOAD.MAX_FILE_SIZE_BYTES
      ? claimedOriginalSize
      : file.size

    if (file.type === 'application/pdf') {
      return apiError(
        'VALIDATION_ERROR',
        'Please convert your PDF to a .txt file and upload that instead.'
      )
    }

    // PDFs are converted to .txt in the browser, so only text formats arrive here.
    if (!/\.(txt|md)$/i.test(file.name)) {
      return apiError('VALIDATION_ERROR', 'Only .txt and .md files are supported.')
    }

    // Postgres text columns cannot store NUL characters, which some PDF
    // extractions produce; leaving them in turns the insert into a 500.
    const text = (await file.text()).replace(/\u0000/g, '')
    const wordCount = text.trim().split(/\s+/).filter(Boolean).length
    const chunks = chunkText(text)

    if (chunks.length === 0) {
      return apiError('VALIDATION_ERROR', 'The file contains no readable text.')
    }

    const summary = env.DISABLE_UPLOAD_SUMMARY === '1' ? '' : await generateSummary(chunks)

    const chunkRows: Array<{ content: string; embedding: number[]; chunk_index: number }> = []
    for (let i = 0; i < chunks.length; i += EMBEDDING_BATCH_SIZE) {
      const batch = chunks.slice(i, i + EMBEDDING_BATCH_SIZE)
      const embeddings = await embedBatch(batch)
      chunkRows.push(...batch.map((content, j) => ({ content, embedding: embeddings[j], chunk_index: i + j })))
    }

    const { data: created, error: createError } = await supabaseAdmin.rpc('create_document_with_chunks', {
      p_name: file.name,
      p_session_id: sessionId,
      p_summary: summary,
      p_size_bytes: sizeBytes,
      p_chunks: chunkRows,
    })
    let documentId: string | number

    if (createError && !isMissingRpcFunction(createError)) throw createError

    if (!createError && created?.[0]) {
      documentId = created[0].document_id
    } else {
      if (!createError) throw new Error('Atomic document persistence returned no document')
      // Older production databases may not have the atomic RPC migration yet.
      // Keep the previously supported service-role insert path as a compatibility
      // fallback; the rollback below attempts to remove partial documents.
      logger.warn('upload', 'Atomic persistence unavailable; using compatibility inserts', {
        error: createError?.message,
        sessionId,
      })

      const { data: doc, error: docError } = await supabaseAdmin
        .from('documents')
        .insert({ name: file.name, session_id: sessionId, summary, size_bytes: sizeBytes })
        .select()
        .single()

      if (docError) throw docError
      docId = doc.id
      documentId = doc.id

      for (let i = 0; i < chunks.length; i += INSERT_BATCH_SIZE) {
        const batch = chunks.slice(i, i + INSERT_BATCH_SIZE)
        const rows = batch.map((content, j) => ({
          document_id: doc.id,
          content,
          embedding_v2: chunkRows[i + j].embedding,
          chunk_index: i + j,
          session_id: sessionId,
        }))
        const { error: chunkError } = await supabaseAdmin.from('chunks').insert(rows)
        if (chunkError) throw chunkError
      }
    }

    logger.info('upload', 'Document uploaded successfully', {
      sessionId,
      documentId,
      chunksCreated: chunks.length,
      wordCount,
    })

    return apiSuccess({ document: { id: documentId, name: file.name, session_id: sessionId, summary, size_bytes: sizeBytes }, chunksCreated: chunks.length, wordCount, summary })
  } catch (err) {
    if (docId) {
      const rollbackErrors: string[] = []
      let documentRemoved = false
      try {
        const { error } = await supabaseAdmin.from('chunks').delete().eq('document_id', docId)
        if (error) rollbackErrors.push(`chunks: ${error.message}`)
      } catch (cleanupErr) {
        rollbackErrors.push(`chunks: ${String(cleanupErr)}`)
      }
      try {
        const { error } = await supabaseAdmin.from('documents').delete().eq('id', docId)
        if (error) rollbackErrors.push(`document: ${error.message}`)
        else documentRemoved = true
      } catch (cleanupErr) {
        rollbackErrors.push(`document: ${String(cleanupErr)}`)
      }
      if (rollbackErrors.length) {
        logger.error('upload', 'Rollback cleanup encountered errors', { errors: rollbackErrors, documentRemoved, docId })
      }
    }
    const cause = (err as { cause?: { code?: string; message?: string } } | null)?.cause
    logger.error('upload', 'Upload failed', {
      error: String(err),
      causeCode: cause?.code,
      causeMessage: cause?.message,
    })
    return handleApiError(err, 'upload')
  }
}
