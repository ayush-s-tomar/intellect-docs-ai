// Resolves the client IP used as the rate-limit key.
//
// Trust assumption: these headers are only trustworthy when the app runs behind
// a proxy that sets or overwrites them, as Vercel does (x-vercel-forwarded-for,
// x-real-ip and x-forwarded-for all carry the real client address there). If
// you deploy somewhere else, make sure your proxy overwrites them, otherwise a
// client can send its own value and dodge the limits.
export function getClientIp(req: Request): string {
  const vercel = req.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
  if (vercel) return vercel
  const realIp = req.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  // x-forwarded-for can hold a comma-separated proxy chain; the first entry is
  // the original client.
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || '127.0.0.1'
}
