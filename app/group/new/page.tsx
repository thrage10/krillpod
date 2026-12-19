'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { getLocalUser } from '@/lib/identity'

export default function NewGroup() {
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
      setError('something went wrong, try again')
    }
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-6">
      <h1 className="text-2xl font-bold mb-8">new group</h1>
      <div className="w-full max-w-sm space-y-3">
        <input
          className="w-full bg-zinc-800 rounded-xl px-4 py-3 text-white placeholder-zinc-500 outline-none focus:ring-2 focus:ring-indigo-500"
          placeholder="group name (e.g. the boys)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
          maxLength={40}
        />
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <button
          onClick={handleCreate}
          disabled={!name.trim() || loading}
          className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 rounded-xl px-4 py-3 font-semibold transition-colors"
        >
          {loading ? 'creating...' : 'create group'}
        </button>
        <button onClick={() => router.back()} className="w-full text-zinc-500 hover:text-zinc-300 py-2 text-sm">
          cancel
        </button>
      </div>
    </main>
  )
}
