'use client'

/**
 * Create Group page — the new-group form.
 * Route: /group/new
 * Creates a group, then redirects to that group's detail page (/group/[inviteCode]).
 */

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { getLocalUser } from '@/lib/identity'

export default function CreateGroupPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleCreate() {
    if (!name.trim()) return
    const user = getLocalUser()
    if (!user) { router.push('/'); return }

    setLoading(true)
    const res = await fetch('/api/group', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name.trim(), userId: user.id }),
    })
    setLoading(false)

    if (res.ok) {
      const group = await res.json()
      router.push(`/group/${group.invite_code}`)
    } else {
      const body = await res.json().catch(() => ({}))
      setError(body.error ?? 'something went wrong, try again')
    }
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <h1 className="kp-cyan text-5xl text-center mb-10 tracking-widest uppercase"
          style={{ textShadow: '0 0 20px #4de3ff4d' }}>
          NEW GROUP
        </h1>
        <div className="relative flex flex-col gap-4">
          <input
            className="kp-input"
            placeholder="GROUP NAME"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
            maxLength={40}
            autoFocus
          />
          {/* Sits in the gap above the form, so it doesn't push anything */}
          {error && (
            <p className="kp-pink text-center tracking-wider text-lg absolute bottom-full inset-x-0 mb-1">{error.toUpperCase()}</p>
          )}
          <button
            className="kp-btn-pink"
            onClick={handleCreate}
            disabled={!name.trim() || loading}
          >
            {loading ? 'CREATING...' : 'CREATE GROUP'}
          </button>
          <button
            onClick={() => router.back()}
            className="kp-drift text-center tracking-wider uppercase text-lg py-2 cursor-pointer hover:text-[#4de3ff] transition-colors"
            style={{ background: 'none', border: 'none', fontFamily: 'var(--font-vt323), monospace' }}
          >
            CANCEL
          </button>
        </div>
      </div>
    </main>
  )
}
