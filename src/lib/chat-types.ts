// Types and fixed copy shared by the workspace page and its helpers.

export interface Document {
  id: string
  name: string
  created_at: string
  size_bytes?: number | null
  word_count?: number
  chunk_count?: number
  summary?: string
}

export interface Message {
  role: 'user' | 'assistant'
  content: string
  sources?: { content: string; document_id: string; document_name?: string | null; similarity?: number | null }[]
  rating?: 1 | -1
}

export type ApiResponse<T> =
  | { success: true; data: T }
  | { success: false; error: string; code: string }

export const WELCOME_MESSAGE: Message = {
  role: 'assistant',
  content: "Welcome. Upload a document, select it from the sidebar, then ask me anything. I'll answer strictly from your document and show you exactly where the answer came from.",
}

export const EXAMPLE_QUESTIONS = [
  'What is this document about?',
  'Summarize the key points',
  'What are the important dates and numbers?',
]

export const HANDBOOK_QUESTIONS = [
  'How many days of paid leave do I get?',
  'Who do I report a lost laptop to?',
  'What is the hotel cap in London?',
]
