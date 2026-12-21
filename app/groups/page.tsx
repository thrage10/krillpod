'use client'

import { Suspense } from 'react'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser, syncLocalUser } from '@/lib/identity'
import type { Group } from '@/lib/types'
import KrillLogo from '@/components/KrillLogo'

function GroupsPageInner() {
  const router = useRouter()
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(true)
  const [groupName, setGroupName] = useState('')
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')

  const [user, setUser] = useState(getLocalUser())

  useEffect(() => {
    syncLocalUser().then((synced) => {
      if (!synced) { router.push('/'); return }
      setUser(synced)
      loadGroups(synced.id)
    })
  }, [])

  async function loadGroups(userId: string) {
    const supabase = createClient()
    const { data } = await supabase
      .from('group_members')
      .select('groups(*)')
      .eq('user_id', userId)

    const fetched: Group[] = (data ?? [])
      .map((r: any) => r.groups)
      .filter(Boolean)
      .sort((a: Group, b: Group) => a.name.localeCompare(b.name))

    setGroups(fetched)
    setLoading(false)
  }

  async function handleJoin() {
    if (!groupName.trim() || !user) return
    setJoining(true)
    setJoinError('')
    try {
      const res = await fetch('/api/group/join', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ groupName: groupName.trim(), userId: user.id }),
      })
      if (res.ok) {
        const group = await res.json()
        router.push(`/group/${group.invite_code}`)
      } else {
        const data = await res.json().catch(() => ({}))
        setJoinError(data.error ?? 'group not found')
      }
    } catch (e: any) {
      setJoinError(e?.message ?? 'something went wrong')
    } finally {
      setJoining(false)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen p-6 max-w-md mx-auto">
      {/* Branding header */}
      <div className="text-center mb-10 mt-6">
        <div className="flex justify-center mb-4">
          <KrillLogo size={1} />
        </div>
        <h1 className="kp-title text-7xl mb-2">KRILLPOD</h1>
        <p className="kp-drift tracking-widest uppercase text-lg">KRILLION WITH YOUR POD</p>
      </div>

      <div className="flex items-center justify-between mb-4">
        <p className="kp-drift uppercase tracking-widest text-base">
          HEY, {user?.nickname?.toUpperCase()}
        </p>
        <button
          onClick={() => { localStorage.removeItem('krillpod_user'); router.replace('/') }}
          style={{
            background: 'none',
            border: 'none',
            fontFamily: 'var(--font-vt323), monospace',
            fontSize: '16px',
            letterSpacing: '0.06em',
            color: '#7d93b8',
            cursor: 'pointer',
            padding: 0,
            textTransform: 'uppercase',
          }}
          className="hover:text-[#4de3ff] transition-colors"
        >
          SWITCH USER
        </button>
      </div>

      {groups.length === 0 ? (
        <div className="kp-panel p-5 mb-6">
          <p className="kp-drift uppercase tracking-wider text-lg">
            YOU'RE NOT IN ANY GROUPS YET.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3 mb-8">
          {groups.map((g) => (
            <button
              key={g.id}
              onClick={() => router.push(`/group/${g.invite_code}`)}
              className="flex items-center justify-between px-5 py-4 text-left"
              style={{
                background: '#ff5d8f',
                boxShadow: '0 0 0 2px #050a14, 0 3px 0 2px #7d1d3c, 0 0 20px #ff5d8f80',
                fontFamily: 'var(--font-vt323), monospace',
                border: 'none',
                cursor: 'pointer',
                width: '100%',
                color: '#050a14',
              }}
            >
              <span className="tracking-wider text-2xl uppercase font-bold">{g.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3">
        <button className="kp-btn-cyan" onClick={() => router.push('/group/new')}>
          CREATE A GROUP
        </button>
        <div className="flex gap-2">
          <input
            className="kp-input"
            placeholder="GROUP NAME"
            value={groupName}
            onChange={(e) => { setGroupName(e.target.value); setJoinError('') }}
            onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
          />
          <button
            className="kp-btn-cyan kp-btn-auto"
            onClick={handleJoin}
            disabled={!groupName.trim() || joining}
            style={{ width: 'auto', flexShrink: 0 }}
          >
            {joining ? '...' : 'JOIN'}
          </button>
        </div>
        {joinError && (
          <p className="kp-pink text-center tracking-wider text-lg">{joinError.toUpperCase()}</p>
        )}
      </div>
    </main>
  )
}

export default function GroupsPage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    }>
      <GroupsPageInner />
    </Suspense>
  )
}
