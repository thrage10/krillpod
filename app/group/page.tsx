'use client'

/**
 * Home — the signed-in user's home base.
 * Route: /group
 * Starts today's dive, and lists the groups you belong to, plus forms to join an
 * existing group or create a new one.
 */

import { Suspense } from 'react'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import posthog from 'posthog-js'
import { getLocalUser, syncLocalUser, clearLocalUser } from '@/lib/identity'
import { getGameDate } from '@/lib/game-date'
import type { Group } from '@/lib/types'
import TodaysDive, { type DiveStatus } from '@/components/TodaysDive'
import KrillLogo from '@/components/KrillLogo'

function HomeScreen() {
  const router = useRouter()
  const [groups, setGroups] = useState<Group[]>([])
  const [dive, setDive] = useState<DiveStatus>({ prompts: 0, answered: 0, total: 0 })
  const [loading, setLoading] = useState(true)
  const [groupName, setGroupName] = useState('')
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')

  const [user, setUser] = useState(getLocalUser())

  useEffect(() => {
    syncLocalUser().then((synced) => {
      if (!synced) { router.push('/'); return }
      setUser(synced)
      load(synced.id)
    })
  }, [])

  async function load(userId: string) {
    const supabase = createClient()
    const date = getGameDate()
    const [{ data }, { count: prompts }, { data: today }] = await Promise.all([
      supabase.from('group_members').select('groups(*)').eq('user_id', userId),
      supabase.from('prompts').select('id', { count: 'exact', head: true }).eq('prompt_date', date),
      supabase.from('dives').select('rounds, total').eq('user_id', userId).eq('prompt_date', date).maybeSingle(),
    ])
    setDive({ prompts: prompts ?? 0, answered: today?.rounds ?? 0, total: today?.total ?? 0 })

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

  // Today's dive done? Drives the dive card and the MY GROUPS colour (green → red).
  const diveFinished = dive.prompts > 0 && dive.answered >= dive.prompts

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
        <p className="uppercase tracking-widest text-base" style={{ color: '#ffffff' }}>
          HEY, {user?.nickname?.toUpperCase()}
        </p>
        <button
          onClick={() => { posthog.capture('user_switched'); clearLocalUser(); router.replace('/') }}
          style={{
            background: '#101d33',
            border: 'none',
            fontFamily: 'var(--font-vt323), monospace',
            fontSize: '15px',
            letterSpacing: '0.08em',
            color: '#e8f1ff',
            cursor: 'pointer',
            padding: '6px 14px 5px',
            textTransform: 'uppercase',
            boxShadow: '0 0 0 2px #050a14, 0 0 0 4px #ffffff, 0 3px 0 4px #1a0a30, 0 0 14px #ffffff4d',
          }}
        >
          SWITCH USER
        </button>
      </div>

      {/* Hide the dive card once today's dive is finished — no recap needed here */}
      {!diveFinished && (
        <TodaysDive {...dive} onOpen={() => router.push(`/dive/${getGameDate()}`)} />
      )}

      {groups.length > 0 ? (
        <div style={{ border: `2px solid ${diveFinished ? '#ff4444' : '#4dff88'}`, boxShadow: `0 0 20px ${diveFinished ? '#ff444420' : '#4dff8820'}`, padding: '14px', marginBottom: '24px' }}>
          <p style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '13px', color: diveFinished ? '#ff4444' : '#4dff88', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: '10px' }}>MY GROUPS</p>
          <div className="flex flex-col gap-3">
            {groups.map((g) => (
              <button
                key={g.id}
                onClick={() => router.push(`/group/${g.invite_code}`)}
                className="flex items-center justify-between px-5 py-4 text-left"
                style={diveFinished ? {
                  background: '#ff5d8f',
                  boxShadow: '0 0 0 2px #050a14, 0 3px 0 2px #7d1d3c, 0 0 20px #ff5d8f80',
                  fontFamily: 'var(--font-vt323), monospace',
                  border: 'none',
                  cursor: 'pointer',
                  width: '100%',
                  color: '#050a14',
                } : {
                  background: '#0f6b38',
                  boxShadow: '0 0 0 2px #050a14, 0 3px 0 2px #063d20, 0 0 20px #4dff8866',
                  fontFamily: 'var(--font-vt323), monospace',
                  border: 'none',
                  cursor: 'pointer',
                  width: '100%',
                  color: '#e8f1ff',
                }}
              >
                <span className="tracking-wider text-2xl uppercase font-bold">{g.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="kp-panel p-5 mb-6">
          <p className="kp-drift uppercase tracking-wider text-lg">YOU'RE NOT IN ANY GROUPS YET.</p>
        </div>
      )}

      <div className="flex flex-col gap-3">
        {/* JOIN — neon blue */}
        <div style={{ border: '2px solid #4de3ff', boxShadow: '0 0 20px #4de3ff20', padding: '14px 14px 12px' }}>
          <p style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '13px', color: '#4de3ff', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: '8px' }}>
            JOIN AN EXISTING GROUP
          </p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              className="kp-input"
              placeholder="GROUP NAME"
              value={groupName}
              onChange={(e) => { setGroupName(e.target.value); setJoinError('') }}
              onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
              style={{ flex: 1, minWidth: 0 }}
            />
            <button
              onClick={handleJoin}
              disabled={!groupName.trim() || joining}
              style={{
                background: '#4de3ff',
                color: '#ffffff',
                fontFamily: 'var(--font-vt323), monospace',
                fontSize: '20px',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                border: 'none',
                cursor: !groupName.trim() || joining ? 'default' : 'pointer',
                padding: '8px 18px',
                boxShadow: '0 0 0 2px #050a14, 0 3px 0 2px #0d4d66, 0 0 12px #4de3ff60',
                flexShrink: 0,
                opacity: !groupName.trim() || joining ? 0.4 : 1,
                whiteSpace: 'nowrap',
              }}
            >
              {joining ? '...' : 'JOIN'}
            </button>
          </div>
          {joinError && (
            <p className="kp-pink tracking-wider text-lg" style={{ marginTop: '8px', textAlign: 'center' }}>{joinError.toUpperCase()}</p>
          )}
        </div>

        {/* OR divider */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ flex: 1, height: '1px', background: '#1b3050' }} />
          <span style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '18px', color: '#7d93b8', letterSpacing: '0.14em' }}>OR</span>
          <div style={{ flex: 1, height: '1px', background: '#1b3050' }} />
        </div>

        {/* CREATE */}
        <button className="kp-btn-purple" onClick={() => router.push('/group/new')}>
          CREATE A NEW GROUP
        </button>
      </div>
    </main>
  )
}

export default function HomePage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    }>
      <HomeScreen />
    </Suspense>
  )
}
