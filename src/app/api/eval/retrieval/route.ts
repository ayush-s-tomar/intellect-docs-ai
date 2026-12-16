import { resolveOwnerScope } from '@/lib/supabase/server'
import { NextRequest } from 'next/server'
import { evalRequestSchema, formatZodError } from '@/lib/validation'
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response'
import { embedQuery } from '@/lib/embeddings'
import { searchChunksHybrid, searchChunksVectorOnly } from '@/lib/chunks-repository'
import { evalRatelimit, safeLimit, getClientIp } from '@/lib/ratelimit'
import { RETRIEVAL } from '@/lib/config'
import { HANDBOOK_CASES, rankOfFact, summarizeRetrieval } from '@/lib/retrievalEval'
import { supabaseAdmin } from '@/lib/supabase-admin'

// Uses only Cohere and Supabase, no LLM, so it costs no Groq tokens.
// Each question is run through hybrid search and through vector-only search.
export const maxDuration = 60

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json()

    const parseResult = evalRequestSchema.safeParse(rawBody)
    if (!parseResult.success) {
      return apiError('VALIDATION_ERROR', formatZodError(parseResult.error))
    }
    const { session_id: requestedScope, document_id } = parseResult.data
    const ownerScope = await resolveOwnerScope(requestedScope)
    if (!ownerScope) return apiError('UNAUTHORIZED', 'Sign in again to access this account workspace.')

    const docId = parseInt(document_id, 10)
    if (isNaN(docId)) {
      return apiError('VALIDATION_ERROR', 'document_id must be a valid number')
    }

    const { data: document, error: documentError } = await supabaseAdmin
      .from('documents')
      .select('id, name')
      .eq('id', docId)
      .eq('session_id', ownerScope)
      .maybeSingle()
    if (documentError) return apiError('UPSTREAM_ERROR', 'Could not verify the benchmark document.')
    if (!document) return apiError('NOT_FOUND', 'Document not found in this workspace.')
    if (document.name.trim().toLowerCase() !== 'company-handbook.txt') {
      return apiError('VALIDATION_ERROR', 'This fixed benchmark is only valid for company-handbook.txt.')
    }

    const { success: allowed } = await safeLimit(evalRatelimit, getClientIp(req))
    if (!allowed) {
      return apiError('RATE_LIMITED', 'Eval limit reached. Please try again later.')
    }

    const items: { question: string; fact: string; hybridRank: number | null; vectorRank: number | null }[] = []

    for (const c of HANDBOOK_CASES) {
      const queryEmbedding = await embedQuery(c.question)
      const params = {
        queryEmbedding,
        matchCount: RETRIEVAL.MATCH_COUNT,
        sessionId: ownerScope,
        docIds: [docId],
      }
      const [hybrid, vector] = await Promise.all([
        searchChunksHybrid({ ...params, queryText: c.question }),
        searchChunksVectorOnly(params),
      ])
      items.push({
        question: c.question,
        fact: c.fact,
        hybridRank: rankOfFact(hybrid, c.fact),
        vectorRank: rankOfFact(vector, c.fact),
      })
    }

    return apiSuccess({
      hybrid: summarizeRetrieval(items.map(i => i.hybridRank)),
      vector: summarizeRetrieval(items.map(i => i.vectorRank)),
      items,
    })
  } catch (err) {
    return handleApiError(err, 'eval.retrieval')
  }
}
