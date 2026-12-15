import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const supabase = await createSupabaseServerClient()
  const code = request.nextUrl.searchParams.get('code')
  if (!supabase || !code) return NextResponse.redirect(new URL('/?auth=error', request.url))

  const { error } = await supabase.auth.exchangeCodeForSession(code)
  return NextResponse.redirect(new URL(error ? '/?auth=error' : '/', request.url))
}
