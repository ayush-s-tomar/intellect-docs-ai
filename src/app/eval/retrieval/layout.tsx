import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Retrieval Check',
  description:
    'LLM-free retrieval evaluation: hit@k and MRR for hybrid search versus vector-only search on known facts.',
  alternates: { canonical: '/eval/retrieval' },
  openGraph: {
    title: 'RAG Retrieval Check | AskMyDocs',
    description: 'Compare hybrid retrieval with vector-only search using Hit@K and MRR.',
    url: '/eval/retrieval',
    type: 'website',
  },
}

export default function RetrievalLayout({ children }: { children: React.ReactNode }) {
  return children
}
