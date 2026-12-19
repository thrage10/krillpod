'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getLocalUser, createUser } from '@/lib/identity'

export default function Home() {
  const router = useRouter()
  const [nickname, setNickname] = useState('')
  const [groupCode, setGroupCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [view, setView] = useState<'entry' | 'menu'>('entry')

  useEffect(() => {
    if (getLocalUser()) setView('menu')
  }, [])

  async function handleStart() {
    if (!nickname.trim()) return
    setLoading(true)
    setError('')
    try {
      await createUser(nickname.trim())
      setView('menu')
    } catch (e: any) {
      setError(e?.message ?? 'something went wrong, try again')
    } finally {
      setLoading(false)
    }
  }

  async function handleJoinGroup() {
    if (!groupCode.trim()) return
    setLoading(true)
    setError('')
    const user = getLocalUser()
    if (!user) { setView('entry'); return }

    try {
      const res = await fetch('/api/group/join', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ inviteCode: groupCode.trim(), userId: user.id }),
      })
      if (res.ok) {
        const group = await res.json()
        router.push(`/group/${group.invite_code}`)
      } else {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'group not found')
      }
    } catch (e: any) {
      setError(e?.message ?? 'something went wrong')
    } finally {
      setLoading(false)
    }
  }

  if (view === 'entry') {
    return (
      <main className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-6">
        <h1 className="text-4xl font-bold tracking-tight mb-2">krillpod</h1>
        <p className="text-zinc-400 mb-10 text-sm">krillion with your crew</p>
        <div className="w-full max-w-sm space-y-3">
          <input
            className="w-full bg-zinc-800 rounded-xl px-4 py-3 text-white placeholder-zinc-500 outline-none focus:ring-2 focus:ring-indigo-500"
            placeholder="pick a nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleStart()}
            maxLength={20}
            autoFocus
          />
          {error && <p className="text-red-400 text-sm text-center">{error}</p>}
          <button
            onClick={handleStart}
            disabled={!nickname.trim() || loading}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 rounded-xl px-4 py-3 font-semibold transition-colors"
          >
            {loading ? 'hold on...' : 'get started'}
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-white flex flex-col items-center justify-center p-6">
      <h1 className="text-4xl font-bold tracking-tight mb-2">krillpod</h1>
      <p className="text-zinc-400 mb-10 text-sm">hey {getLocalUser()?.nickname}</p>
      <div className="w-full max-w-sm space-y-3">
        <button
          onClick={() => router.push('/group/new')}
          className="w-full bg-indigo-600 hover:bg-indigo-500 rounded-xl px-4 py-3 font-semibold transition-colors"
        >
          create a group
        </button>
        {error && <p className="text-red-400 text-sm text-center">{error}</p>}
        <div className="flex gap-2">
          <input
            className="flex-1 bg-zinc-800 rounded-xl px-4 py-3 text-white placeholder-zinc-500 outline-none focus:ring-2 focus:ring-indigo-500 uppercase tracking-widest"
            placeholder="group code"
            value={groupCode}
            onChange={(e) => setGroupCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === 'Enter' && handleJoinGroup()}
            maxLength={6}
          />
          <button
            onClick={handleJoinGroup}
            disabled={groupCode.length < 4 || loading}
            className="bg-zinc-700 hover:bg-zinc-600 disabled:opacity-40 rounded-xl px-4 py-3 font-semibold transition-colors"
          >
            join
          </button>
        </div>
      </div>
    </main>
  )
}
