'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { User } from '@supabase/supabase-js'
import { getBrowserSupabase } from '@/lib/supabase/browser'

export default function AccountControl() {
  const supabase = useMemo(() => getBrowserSupabase(), [])
  const [user, setUser] = useState<User | null>(null)
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const dialogRef = useRef<HTMLElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!supabase) return
    void supabase.auth.getUser()
      .then(({ data }) => {
        setUser(data.user)
        if (data.user) setOpen(false)
      })
      .catch(() => setUser(null))

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        setNotice('')
        setError('')
        setOpen(false)
      }
    })
    return () => subscription.unsubscribe()
  }, [supabase])

  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('auth') !== 'error') return

    url.searchParams.delete('auth')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
    queueMicrotask(() => {
      setError('This sign-in link could not be verified or has expired. Request a fresh one.')
      setOpen(true)
    })
  }, [])

  useEffect(() => {
    if (!open) return
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusTimer = window.setTimeout(() => emailRef.current?.focus(), 0)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setOpen(false)
        return
      }
      if (event.key !== 'Tab' || !dialogRef.current) return
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      )]
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown)
      previouslyFocused?.focus()
    }
  }, [open])

  const sendLink = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (!supabase) {
        setError('Email sign-in is not configured for this deployment.')
        return
      }
      const { error: signInError } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      })
      if (signInError) setError('Could not send a sign-in link. Check the email and try again.')
      else setNotice('Check your inbox for a secure sign-in link.')
    } catch {
      setError('Could not reach the sign-in service. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const signOut = async () => {
    setBusy(true)
    try {
      if (!supabase) return
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) setError('Sign-out failed. Please retry.')
    } catch {
      setError('Could not reach the sign-in service. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {user ? (
        <div className="flex items-center gap-2">
          <span className="hidden xl:inline max-w-40 truncate text-xs text-slate-500" title={user.email ?? undefined}>
            {user.email}
          </span>
          <button type="button" onClick={signOut} disabled={busy} className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:border-slate-500 hover:text-white disabled:opacity-50">
            {busy ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => { setOpen(true); setError(''); setNotice('') }} className="rounded-lg border border-[#b8f36b]/30 bg-[#b8f36b]/10 px-3 py-1.5 text-xs font-medium text-[#cafa9d] hover:bg-[#b8f36b]/15">
          Sign in
        </button>
      )}
      {error && <span role="status" className="sr-only">{error}</span>}

      {open && !user && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false) }}>
          <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="account-title" className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111923] p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] uppercase tracking-[.18em] text-[#b8f36b]">Your private workspace</p>
                <h2 id="account-title" className="mt-2 text-xl font-semibold text-white">Save your library</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">Sign in with an email link to access your documents across devices. Guest uploads can be linked to this account.</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close sign in" className="rounded-md px-2 py-1 text-slate-400 hover:text-white">×</button>
            </div>
            {supabase ? (
              <form onSubmit={sendLink} className="space-y-3">
                <label htmlFor="account-email" className="block text-xs font-medium text-slate-300">Email address</label>
                <input ref={emailRef} id="account-email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" className="w-full rounded-xl border border-white/10 bg-[#0a1118] px-4 py-3 text-sm text-white outline-none focus:border-[#b8f36b]/60" />
                <button type="submit" disabled={busy} className="w-full rounded-xl bg-[#b8f36b] px-4 py-3 text-sm font-semibold text-[#11170c] hover:bg-[#cafa9d] disabled:opacity-50">
                  {busy ? 'Sending link…' : 'Email me a sign-in link'}
                </button>
              </form>
            ) : (
              <p role="status" className="rounded-lg border border-amber-400/20 bg-amber-400/5 p-3 text-sm leading-relaxed text-amber-200">
                Email sign-in is not enabled on this deployment. Configure the Supabase URL and public publishable key, enable Email sign-in, and allow this site&apos;s <code>/auth/callback</code> URL in Supabase Redirect URLs.
              </p>
            )}
            {notice && <p role="status" className="mt-4 rounded-lg border border-[#b8f36b]/20 bg-[#b8f36b]/5 p-3 text-sm text-[#cafa9d]">{notice}</p>}
            {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-300">{error}</p>}
            <p className="mt-4 text-xs leading-relaxed text-slate-500">Account documents are kept until you delete them. Guest documents expire after 14 days.</p>
          </section>
        </div>,
        document.body
      )}
    </>
  )
}
