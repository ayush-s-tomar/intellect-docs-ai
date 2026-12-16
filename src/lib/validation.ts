import { z } from 'zod'

// Guest requests use server-signed tokens. The bootstrap endpoint still accepts a
// UUID so existing browser workspaces can migrate without losing their data.
export const sessionIdSchema = z.string().uuid('session_id must be a valid UUID')
export const guestSessionTokenSchema = z.string().regex(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, 'session_id must be a signed guest token')
export const sessionScopeSchema = z.union([
  sessionIdSchema,
  guestSessionTokenSchema,
  z.string().regex(/^account:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, 'session_id must be a valid owner scope'),
])

// Document ids are bigint primary keys: digits only.
const documentIdStringSchema = z.string().regex(/^\d+$/, 'Document id must be a number')

export const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z
    .string()
    .min(1, 'Message content cannot be empty')
    .max(20000, 'Message content is too long'),
})

export const chatRequestSchema = z.object({
  messages: z
    .array(chatMessageSchema)
    .min(1, 'At least one message is required')
    .max(50, 'Too many messages'),
  selectedDocIds: z
    .array(z.union([z.string(), z.number()]).transform(val => String(val)))
    .max(50, 'Too many documents selected')
    .default([]),
  session_id: sessionScopeSchema,
})

export const evalRequestSchema = z.object({
  session_id: sessionScopeSchema,
  document_id: z.union([z.string(), z.number()]).transform(val => String(val)),
})

export const documentsDeleteSchema = z.object({
  id: documentIdStringSchema,
}).strict()

export const documentsRenameSchema = z.object({
  id: documentIdStringSchema,
  name: z.string().trim().min(1, 'Name cannot be empty').max(160, 'Name is too long')
    .refine(value => !/[\u0000-\u001f\u007f]/.test(value), 'Name contains invalid characters'),
}).strict()

export const clearGuestWorkspaceSchema = z.object({
  clear_workspace: z.literal(true),
}).strict()

export const documentsDeleteActionSchema = z.union([
  documentsDeleteSchema,
  clearGuestWorkspaceSchema,
])

export const documentsQuerySchema = z.object({
  session_id: sessionScopeSchema,
})

export const uploadFieldsSchema = z.object({
  session_id: sessionScopeSchema,
})

export const feedbackRequestSchema = z.object({
  session_id: sessionScopeSchema,
  rating: z.union([z.literal(1), z.literal(-1)]),
  question: z.string().max(500, 'Question is too long').default(''),
  answer: z.string().max(2000, 'Answer is too long').default(''),
  sourcesCount: z.number().int().min(0).max(50).default(0),
})

export function formatZodError(error: z.ZodError): string {
  return error.issues
    .map(issue => `${issue.path.join('.') || 'body'}: ${issue.message}`)
    .join('; ')
}
