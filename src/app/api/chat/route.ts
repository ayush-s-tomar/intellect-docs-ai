import { resolveOwnerScope } from '@/lib/supabase/server'
import { NextRequest, NextResponse } from 'next/server'
import Groq from 'groq-sdk'
import { embedQuery } from '@/lib/embeddings'
import { chatRatelimit, safeLimit, getClientIp } from '@/lib/ratelimit'
import { chatRequestSchema, formatZodError } from '@/lib/validation'
import { env } from '@/lib/env'
import { apiError, handleApiError, ApiHandledError } from '@/lib/api-response'
import { searchChunksHybrid, chunksToContext, chunksToSources } from '@/lib/chunks-repository'
import { CHAT, RETRIEVAL } from '@/lib/config'
import { logger } from '@/lib/logger'
import { isGroqDailyLimitError, isGroqRateLimitError, DAILY_LIMIT_MESSAGE } from '@/lib/groq-errors'
import { buildSystemPrompt } from '@/lib/prompts'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { isBroadDocumentQuestion } from '@/lib/generic-question'

const groq = new Groq({ apiKey: env.GROQ_API_KEY })

export async function POST(req: NextRequest) {
  try {
    const startedAt = Date.now()
    const rawBody = await req.json()

    const parseResult = chatRequestSchema.safeParse(rawBody)
    if (!parseResult.success) {
      return apiError('VALIDATION_ERROR', formatZodError(parseResult.error))
    }
    const { messages, selectedDocIds, session_id: requestedScope } = parseResult.data
    const ownerScope = await resolveOwnerScope(requestedScope)
    if (!ownerScope) return apiError('UNAUTHORIZED', 'Sign in again to access this account workspace.')
    const userQuery = messages[messages.length - 1].content

    const ip = getClientIp(req)

    const { success, limit, remaining } = await safeLimit(chatRatelimit, ip)

    if (!success) {
      return apiError(
        'RATE_LIMITED',
        'Too many requests. Please wait a minute before asking again.',
        {
          'X-RateLimit-Limit': limit.toString(),
          'X-RateLimit-Remaining': remaining.toString(),
        }
      )
    }

    const queryEmbedding = await embedQuery(userQuery)

    const parsedIds = selectedDocIds
      .map((id: string) => parseInt(id, 10))
      .filter(Number.isFinite)
    const docIds = parsedIds.length ? parsedIds : [-1]

    const finalChunks = await searchChunksHybrid({
      queryText: userQuery,
      queryEmbedding,
      matchCount: RETRIEVAL.MATCH_COUNT,
      sessionId: ownerScope,
      docIds,
    })

    const broadQuestion = isBroadDocumentQuestion(userQuery)
    let broadContext = ''

    if (broadQuestion) {
      const { data: broadDocuments, error: broadDocumentsError } = await supabaseAdmin
        .from('documents')
        .select('id, name, summary')
        .eq('session_id', ownerScope)
        .in('id', docIds)

      if (broadDocumentsError) {
        logger.warn('chat', 'Could not load broad-question document summaries', { error: broadDocumentsError.message })
      }

      const { data: broadChunks, error: broadChunksError } = await supabaseAdmin
        .from('chunks')
        .select('document_id, content, chunk_index')
        .eq('session_id', ownerScope)
        .in('document_id', docIds)
        .order('document_id', { ascending: true })
        .order('chunk_index', { ascending: true })

      if (broadChunksError) {
        logger.warn('chat', 'Could not load broad-question opening chunks', { error: broadChunksError.message })
      }

      const documentNames = new Map(
        (broadDocuments ?? []).map(document => [String(document.id), document.name])
      )
      const summarySections = (broadDocuments ?? [])
        .filter(document => typeof document.summary === 'string' && document.summary.trim())
        .map(document => `[Document summary: ${document.name}]\n${document.summary.trim()}`)

      const firstChunksByDocument = new Map<number, { content: string; document_id: number }[]>()
      for (const chunk of broadChunks ?? []) {
        if (!chunk.content || !chunk.content.trim()) continue
        const documentId = Number(chunk.document_id)
        const existing = firstChunksByDocument.get(documentId) ?? []
        if (existing.length < 3) existing.push({ document_id: documentId, content: chunk.content.trim() })
        firstChunksByDocument.set(documentId, existing)
      }

      const openingSections: string[] = []
      for (const [documentId, chunks] of firstChunksByDocument) {
        const name = documentNames.get(String(documentId)) ?? 'Selected document'
        openingSections.push(
          `[Opening excerpts: ${name}]\n${chunks.map((chunk, index) => `[Opening chunk ${index + 1}]\n${chunk.content}`).join('\n\n')}`
        )
      }

      broadContext = [...summarySections, ...openingSections].filter(Boolean).join('\n\n')
    }

    const normalContext = chunksToContext(finalChunks)
    const context = broadContext
      ? `${broadContext}\n\n${normalContext === 'No context found.' ? '' : normalContext}`.trim()
      : normalContext

    const { data: sourceDocuments, error: sourceDocumentsError } = finalChunks.length
      ? await supabaseAdmin
          .from('documents')
          .select('id, name')
          .eq('session_id', ownerScope)
          .in('id', docIds)
      : { data: [], error: null }
    if (sourceDocumentsError) {
      logger.warn('chat', 'Could not load source document names', { error: sourceDocumentsError.message })
    }
    const sourceNames = new Map((sourceDocuments ?? []).map(document => [String(document.id), document.name]))
    const sources = chunksToSources(finalChunks).map(source => ({
      ...source,
      document_name: sourceNames.get(String(source.document_id)) ?? null,
    }))

    if (sources.length === 0 && (!broadQuestion || !broadContext.trim())) {
      const noPassage = 'I could not find a relevant passage in the selected documents. Try a more specific question or select another document.'
      const body = [
        `data: ${JSON.stringify({ sources: [] })}`,
        `data: ${JSON.stringify({ text: noPassage })}`,
        'data: [DONE]',
        '',
        '',
      ].join('\n')
      return new NextResponse(body, {
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
      })
    }

    const priorHistory = messages.slice(0, -1).slice(-CHAT.MAX_HISTORY_MESSAGES)

    const fullMessages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
      {
        role: 'system',
        content: buildSystemPrompt(context)
      },
      ...priorHistory.map(m => ({ role: m.role, content: m.content })),
      {
        role: 'user',
        content: userQuery
      }
    ]

    let stream
    try {
      stream = await groq.chat.completions.create({
        model: 'openai/gpt-oss-20b',
        stream: true,
        temperature: 0.2,
        messages: fullMessages,
      })
    } catch (err) {
      // Log the detail, but never send provider error text (it can include account ids) to the browser.
      logger.error('chat', 'Groq request failed', { error: err instanceof Error ? err.message : 'unknown error' })
      if (isGroqDailyLimitError(err)) throw new ApiHandledError('UPSTREAM_ERROR', DAILY_LIMIT_MESSAGE)
      if (isGroqRateLimitError(err)) {
        throw new ApiHandledError('UPSTREAM_ERROR', 'The AI service is busy right now. Please try again in a minute.')
      }
      throw new ApiHandledError('UPSTREAM_ERROR', 'The AI service is unavailable right now. Please try again.')
    }

    const encoder = new TextEncoder()
    const readable = new ReadableStream({
      async start(controller) {
        // Enqueue can throw if the client disconnected; that is not an error worth surfacing.
        const send = (payload: string) => {
          try {
            controller.enqueue(encoder.encode(payload))
          } catch {
            /* client disconnected */
          }
        }

        let emittedChars = 0
        let finishReason: string | null = null

        try {
          send(`data: ${JSON.stringify({ sources })}\n\n`)
          for await (const chunk of stream) {
            const choice = chunk.choices[0]
            if (choice?.finish_reason) finishReason = choice.finish_reason
            const text = choice?.delta?.content || ''
            if (text) {
              emittedChars += text.length
              send(`data: ${JSON.stringify({ text })}\n\n`)
            }
          }

          if (emittedChars === 0) {
            send(`data: ${JSON.stringify({ text: 'The model returned an empty response. Please try asking again.' })}\n\n`)
          }
          if (emittedChars === 0 || (finishReason && finishReason !== 'stop')) {
            logger.warn('chat', 'Abnormal model completion', {
              finishReason,
              emittedChars,
              sourceCount: sources.length,
              latencyMs: Date.now() - startedAt,
            })
          }
        } catch (err) {
          logger.error('chat', 'Stream interrupted', {
            error: err instanceof Error ? err.message : 'unknown error',
            emittedChars,
            latencyMs: Date.now() - startedAt,
          })
          send(`data: ${JSON.stringify({ text: '\n\n[The response was interrupted. Please try again.]' })}\n\n`)
        } finally {
          send('data: [DONE]\n\n')
          try {
            controller.close()
          } catch {
            /* already closed */
          }
        }
      },
    })

    return new NextResponse(readable, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
    })

  } catch (err) {
    return handleApiError(err, 'chat')
  }
}
