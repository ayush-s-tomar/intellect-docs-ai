import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { rpc: vi.fn() } }))
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }))

import { supabaseAdmin } from '@/lib/supabase-admin'
import { searchChunksHybrid } from './chunks-repository'

const rpcMock = supabaseAdmin.rpc as unknown as ReturnType<typeof vi.fn>
const params = {
  queryText: 'What is the policy?',
  queryEmbedding: [0.1, 0.2],
  matchCount: 5,
  sessionId: 'guest-session',
  docIds: [42],
}

describe('searchChunksHybrid', () => {
  beforeEach(() => vi.clearAllMocks())

  it('keeps a successful empty hybrid search as a genuine no-match', async () => {
    rpcMock.mockResolvedValueOnce({ data: [], error: null })

    await expect(searchChunksHybrid(params)).resolves.toEqual([])
    expect(rpcMock).toHaveBeenCalledTimes(1)
    expect(rpcMock.mock.calls[0][0]).toBe('hybrid_search_chunks')
  })

  it('uses vector-ranked results only when hybrid search fails', async () => {
    rpcMock
      .mockResolvedValueOnce({ data: null, error: { message: 'hybrid RPC unavailable' } })
      .mockResolvedValueOnce({
        data: [{ content: 'Relevant passage', document_id: 42, similarity: 0.83 }],
        error: null,
      })

    await expect(searchChunksHybrid(params)).resolves.toEqual([
      { content: 'Relevant passage', document_id: 42, similarity: 0.83 },
    ])
    expect(rpcMock.mock.calls.map(([name]) => name)).toEqual(['hybrid_search_chunks', 'match_chunks'])
  })

  it('fails safely when both ranked search paths are unavailable', async () => {
    rpcMock
      .mockResolvedValueOnce({ data: null, error: { message: 'hybrid RPC unavailable' } })
      .mockResolvedValueOnce({ data: null, error: { message: 'vector RPC unavailable' } })

    await expect(searchChunksHybrid(params)).rejects.toThrow('Ranked document search is temporarily unavailable.')
  })
})
