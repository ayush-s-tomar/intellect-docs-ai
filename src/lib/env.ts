import { z } from 'zod'

// The browser uses Supabase only for email-link authentication; document data
// is read and written through API routes using the service-role key.
// NEXT_PUBLIC_SUPABASE_URL keeps its name only because it already exists in
// deployed environments; it is a URL, not a secret.
const envSchema = z.object({
  GROQ_API_KEY: z.string().min(1, 'GROQ_API_KEY is required — get one at console.groq.com'),
  COHERE_API_KEY: z.string().min(1, 'COHERE_API_KEY is required — get one at dashboard.cohere.com'),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url('NEXT_PUBLIC_SUPABASE_URL must be a valid URL'),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  UPSTASH_REDIS_REST_URL: z.string().url('UPSTASH_REDIS_REST_URL must be a valid URL'),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1, 'UPSTASH_REDIS_REST_TOKEN is required'),
  GUEST_SESSION_SECRET: z.string().min(32, 'GUEST_SESSION_SECRET must be at least 32 characters'),
  // Set to "1" to skip the 2-sentence summary generated on upload. It saves one
  // Groq call per upload, which matters on a free-tier daily token limit.
  // An empty value (as in .env.example) counts as unset.
  DISABLE_UPLOAD_SUMMARY: z.preprocess(v => (v === '' ? undefined : v), z.enum(['0', '1']).optional()),
})

type Env = z.infer<typeof envSchema>

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env)
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map(issue => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n')
    throw new Error(
      `❌ Invalid environment configuration:\n${issues}\n\nCheck your .env.local file (or Vercel project settings) against README.md's setup section.`
    )
  }
  return parsed.data
}

export const env = loadEnv()
