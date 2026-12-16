-- Day 2 hardening: keep multi-row workspace mutations atomic.

CREATE OR REPLACE FUNCTION public.create_document_with_chunks(
  p_name text,
  p_session_id text,
  p_summary text,
  p_size_bytes bigint,
  p_chunks jsonb
)
RETURNS TABLE(document_id bigint, chunks_created integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_document_id bigint;
BEGIN
  IF p_session_id !~ '^(account:)?[0-9a-fA-F-]{36}$' THEN
    RAISE EXCEPTION 'invalid owner scope';
  END IF;
  IF jsonb_typeof(p_chunks) <> 'array' OR jsonb_array_length(p_chunks) = 0 THEN
    RAISE EXCEPTION 'chunks are required';
  END IF;

  INSERT INTO documents(name, session_id, summary, size_bytes)
  VALUES (p_name, p_session_id, p_summary, p_size_bytes)
  RETURNING id INTO v_document_id;

  INSERT INTO chunks(document_id, content, embedding_v2, chunk_index, session_id)
  SELECT v_document_id, r.content, (r.embedding::text)::vector(384), r.chunk_index, p_session_id
  FROM jsonb_to_recordset(p_chunks) AS r(
    content text,
    embedding jsonb,
    chunk_index integer
  );

  RETURN QUERY SELECT v_document_id, jsonb_array_length(p_chunks);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_owned_document(
  p_document_id bigint,
  p_session_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM documents
  WHERE id = p_document_id AND session_id = p_session_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_guest_workspace(
  p_session_id text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF p_session_id !~ '^[0-9a-fA-F-]{36}$' THEN
    RAISE EXCEPTION 'guest workspace only';
  END IF;

  DELETE FROM feedback WHERE session_id = p_session_id;
  DELETE FROM documents WHERE session_id = p_session_id;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.create_document_with_chunks(text, text, text, bigint, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delete_owned_document(bigint, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.clear_guest_workspace(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_document_with_chunks(text, text, text, bigint, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.delete_owned_document(bigint, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.clear_guest_workspace(text) TO service_role;
