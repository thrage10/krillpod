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
import { syncLocalUser, type LocalUser } from '@/lib/identity'
import { getGameDate } from '@/lib/game-date'
import type { Group } from '@/lib/types'
import TodaysDive, { type DiveStatus } from '@/components/TodaysDive'
import KrillLogo from '@/components/KrillLogo'
import Loading, { LoadingText } from '@/components/Loading'

function HomeScreen() {
  const router = useRouter()
  const [groups, setGroups] = useState<Group[]>([])
  const [dive, setDive] = useState<DiveStatus>({ prompts: 0, answered: 0, total: 0 })
  const [loading, setLoading] = useState(true)
  const [groupName, setGroupName] = useState('')
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')

  const [user, setUser] = useState<LocalUser | null>(null)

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

  // Today's dive done? Drives the dive card and the MY GROUPS colour (green → red).
  const diveFinished = dive.prompts > 0 && dive.answered >= dive.prompts

  return (
    <main className="min-h-screen p-6">
      <div className="kp-column">
        {/* Branding header */}
        <div className="text-center mb-10 mt-14">
          <div className="flex justify-center mb-4">
            <KrillLogo size={1} />
          </div>
          <h1 className="kp-title text-7xl mb-2">KRILLPOD</h1>
        </div>

        <p className="uppercase tracking-widest text-base mb-4 min-h-6" style={{ color: '#ffffff' }}>
          {user && <span className="kp-appear">HEY, {user.nickname.toUpperCase()}</span>}
        </p>

        {loading ? <LoadingText /> : (
          <div className="kp-appear">
            {/* Hide the dive card once today's dive is finished — no recap needed here */}
            {!diveFinished && (
              <TodaysDive {...dive} onOpen={() => router.push(`/dive/${getGameDate()}`)} />
            )}

            {groups.length > 0 ? (
              <div style={{ border: `2px solid ${diveFinished ? '#ff5252' : '#4dff88'}`, boxShadow: `0 0 20px ${diveFinished ? '#ff525220' : '#4dff8820'}`, padding: '20px', marginBottom: '32px' }}>
                <p style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '13px', color: diveFinished ? '#ff5252' : '#4dff88', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: '10px' }}>MY GROUPS</p>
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

            <button
              onClick={() => router.push('/group/leaderboard')}
              className="flex w-full justify-between items-center px-5 py-4 mb-8 text-left tracking-wider text-2xl uppercase cursor-pointer"
              style={{ background: '#101d33', boxShadow: '0 0 0 1px #1b3050' }}
            >
              GLOBAL LEADERBOARD
              <svg width="10" height="16" viewBox="0 0 14 22" fill="none" stroke="#7d93b8" strokeWidth="3" aria-hidden="true"><path d="m2 2 9 9-9 9" /></svg>
            </button>

            <div className="flex flex-col gap-3">
              {/* JOIN — neon blue */}
              <div style={{ border: '2px solid #4de3ff', boxShadow: '0 0 20px #4de3ff20', padding: '20px' }}>
                {/* An error takes the heading's place, so nothing below it moves */}
                <p style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: joinError ? '16px' : '13px', lineHeight: '20px', color: joinError ? '#ff5d8f' : '#4de3ff', letterSpacing: joinError ? '0.03em' : '0.14em', textTransform: 'uppercase', marginBottom: '8px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {joinError || 'JOIN AN EXISTING GROUP'}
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
                      background: !groupName.trim() || joining ? '#2b5f6e' : '#4de3ff',
                      color: '#ffffff',
                      fontFamily: 'var(--font-vt323), monospace',
                      fontSize: '20px',
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      border: 'none',
                      cursor: !groupName.trim() || joining ? 'default' : 'pointer',
                      padding: '8px 18px',
                      minWidth: 'calc(36px + 4.4ch)', // JOIN's width, so "..." doesn't resize the input
                      boxShadow: '0 0 0 2px #050a14, 0 3px 0 2px #0d4d66, 0 0 12px #4de3ff60',
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {joining ? '...' : 'JOIN'}
                  </button>
                </div>
              </div>

              {/* OR divider */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ flex: 1, height: '1px', background: '#1b3050' }} />
                <span style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '18px', color: '#7d93b8', letterSpacing: '0.14em' }}>OR</span>
                <div style={{ flex: 1, height: '1px', background: '#1b3050' }} />
              </div>

              {/* CREATE */}
              {/* The button's outline is drawn 6px outside it */}
              <div className="px-1.5">
                <button className="kp-btn-purple" onClick={() => router.push('/group/new')}>
                  CREATE A NEW GROUP
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

export default function HomePage() {
  return (
    <Suspense fallback={<Loading />}>
      <HomeScreen />
    </Suspense>
  )
}
