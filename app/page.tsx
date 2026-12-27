'use client'

/**
 * Landing page — the app's front door.
 * Route: /
 * Asks for a nickname, creates/loads the local user, then sends them to their
 * home page (the groups list).
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import posthog from 'posthog-js'
import { syncLocalUser, createUser } from '@/lib/identity'
import KrillLogo from '@/components/KrillLogo'

// Runs before the first paint, which React can't. Only the server's copy is executable: React
// warns about rendering real scripts in the browser, where this one isn't needed.
const MARK_SIGNED_IN = `try{if(localStorage.getItem('krillpod_user'))document.documentElement.dataset.signedIn=''}catch{}`

export default function LandingPage() {
  const router = useRouter()
  const [nickname, setNickname] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    syncLocalUser().then((user) => {
      if (user) router.replace('/group')
      else delete document.documentElement.dataset.signedIn
    })
  }, [])

  const [isReturning, setIsReturning] = useState(false)

  async function handleStart() {
    if (!nickname.trim()) return
    setLoading(true)
    setError('')
    try {
      const result = await createUser(nickname.trim())
      setIsReturning(result.isReturning)
      posthog.capture(result.isReturning ? 'user_logged_in' : 'user_signed_up')
      router.replace('/group')
    } catch (e: any) {
      setError(e?.message ?? 'something went wrong, try again')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="kp-landing min-h-screen flex flex-col items-center justify-center p-6">
      <script
        type={typeof window === 'undefined' ? 'text/javascript' : 'text/plain'}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: MARK_SIGNED_IN }}
      />
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-4">
          <KrillLogo size={1} />
        </div>
        <h1 className="kp-title text-7xl text-center mb-10">KRILLPOD</h1>
        <div className="relative flex flex-col gap-4">
          <input
            className="kp-input"
            placeholder="NICKNAME"
            value={nickname}
            onChange={(e) => { setNickname(e.target.value); setError('') }}
            onKeyDown={(e) => e.key === 'Enter' && handleStart()}
            maxLength={20}
            autoFocus
          />
          {/* Sits in the gap above the form, so it doesn't push anything */}
          {error && (
            <p className="kp-pink text-center tracking-wider text-lg absolute bottom-full inset-x-0 mb-1">{error.toUpperCase()}</p>
          )}
          <button
            className="kp-btn-pink"
            onClick={handleStart}
            disabled={!nickname.trim() || loading}
          >
            {loading ? 'CHECKING...' : isReturning ? 'WELCOME BACK' : 'GET STARTED'}
          </button>
        </div>
      </div>
    </main>
  )
}
