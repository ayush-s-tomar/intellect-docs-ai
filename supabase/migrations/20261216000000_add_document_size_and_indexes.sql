-- Add document byte metadata and indexes used by scoped reads, deletes, and retrieval.
-- Safe for existing rows: size_bytes remains nullable for documents uploaded before this change.
ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS size_bytes BIGINT;

-- Supports FK checks and document-scoped chunk deletion.
CREATE INDEX IF NOT EXISTS idx_chunks_document_id
  ON public.chunks (document_id);

-- Supports the common session + selected-document retrieval filter.
CREATE INDEX IF NOT EXISTS idx_chunks_session_document_id
  ON public.chunks (session_id, document_id);

-- Supports listing a workspace's newest documents first.
CREATE INDEX IF NOT EXISTS idx_documents_session_created_at
  ON public.documents (session_id, created_at DESC);
