'use client'

/**
 * Landing page — the app's front door.
 * Route: /
 * Asks for a nickname, creates/loads the local user, then sends them to
 * the group they'll most want to see (or home, if they aren't in one).
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import posthog from 'posthog-js'
import { syncLocalUser, createUser } from '@/lib/identity'
import { landingPath } from '@/lib/pod'
import { createClient } from '@/lib/supabase/client'
import KrillLogo from '@/components/KrillLogo'

export default function LandingPage() {
  const router = useRouter()
  const [nickname, setNickname] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    syncLocalUser().then(async (user) => {
      if (user) router.replace(await landingPath(createClient(), user.id))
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
      router.replace(await landingPath(createClient(), result.id))
    } catch (e: any) {
      setError(e?.message ?? 'something went wrong, try again')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="flex justify-center mb-4">
          <KrillLogo size={1} />
        </div>
        <h1 className="kp-title text-7xl text-center mb-3">KRILLPOD</h1>
        <p className="kp-drift text-center mb-10 tracking-widest uppercase text-lg">
          KRILLION WITH YOUR POD
        </p>
        <div className="flex flex-col gap-4">
          <input
            className="kp-input"
            placeholder="NICKNAME"
            value={nickname}
            onChange={(e) => { setNickname(e.target.value); setError('') }}
            onKeyDown={(e) => e.key === 'Enter' && handleStart()}
            maxLength={20}
            autoFocus
          />
          {error && (
            <p className="kp-pink text-center tracking-wider text-lg">{error.toUpperCase()}</p>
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
