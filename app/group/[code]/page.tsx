'use client'

import { Suspense } from 'react'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser } from '@/lib/identity'
import { getGameDate } from '@/lib/game-date'
import type { Group, Room } from '@/lib/types'
import { TIER_POINTS, TIER_LABELS } from '@/lib/types'

type TodayPlayer = {
  nickname: string
  total: number
  rounds: { promptText: string; answer: string | null; score: number | null }[]
}

function GroupPageInner() {
  const { code } = useParams<{ code: string }>()
  const router = useRouter()
  const [group, setGroup] = useState<Group | null>(null)
  const [members, setMembers] = useState<{ nickname: string }[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [leaderboard, setLeaderboard] = useState<{ nickname: string; total: number; games: number }[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [todayPromptId, setTodayPromptId] = useState<string | null>(null)
  const [todayRoom, setTodayRoom] = useState<Room | null>(null)
  const [hasPlayedToday, setHasPlayedToday] = useState(false)
  const [todayPlayers, setTodayPlayers] = useState<TodayPlayer[]>([])

  const user = getLocalUser()

  useEffect(() => {
    if (!user) { router.push('/'); return }
    loadGroup()
  }, [code])

  async function loadGroup() {
    const supabase = createClient()

    const { data: g } = await supabase
      .from('groups')
      .select()
      .eq('invite_code', code)
      .single()

    if (!g) { router.push('/'); return }
    setGroup(g)

    // Need user_id for cross-group submission lookup
    const { data: memberRows } = await supabase
      .from('group_members')
      .select('user_id, users(nickname)')
      .eq('group_id', g.id)

    const memberUserIds = (memberRows ?? []).map((r: any) => r.user_id as string)
    // Deduplicate by nickname (guards against duplicate user rows before DB constraint is enforced)
    const seenNicks = new Set<string>()
    setMembers((memberRows ?? []).flatMap((r: any) => {
      const nick = r.users?.nickname ?? '?'
      if (seenNicks.has(nick.toLowerCase())) return []
      seenNicks.add(nick.toLowerCase())
      return [{ nickname: nick }]
    }))

    const { data: roomRows } = await supabase
      .from('rooms')
      .select()
      .eq('group_id', g.id)
      .order('created_at', { ascending: false })
      .limit(10)

    setRooms(roomRows ?? [])

    const gameDate = getGameDate()

    // Today's revealed rooms across all groups (cross-group: member may have played from a different group's room)
    if (memberUserIds.length > 0) {
      const { data: todayRevealedRooms } = await supabase
        .from('rooms')
        .select('id')
        .eq('prompt_date', gameDate)
        .eq('status', 'revealed')

      const todayRevealedIds = (todayRevealedRooms ?? []).map((r: any) => r.id as string)

      if (todayRevealedIds.length > 0) {
        const { data: subs } = await supabase
          .from('submissions')
          .select('user_id, score, room_id, users(nickname)')
          .in('user_id', memberUserIds)
          .in('room_id', todayRevealedIds)

        const totals: Record<string, { nickname: string; total: number; games: Set<string> }> = {}
        ;(subs ?? []).forEach((s: any) => {
          const uid = s.user_id
          const pts = TIER_POINTS[s.score ?? 0] ?? (s.score ?? 0)
          if (!totals[uid]) totals[uid] = { nickname: s.users?.nickname ?? '?', total: 0, games: new Set() }
          totals[uid].total += pts
          totals[uid].games.add(s.room_id ?? '')
        })
        setLeaderboard(
          Object.values(totals)
            .map(({ nickname, total, games }) => ({ nickname, total, games: games.size }))
            .sort((a, b) => b.total - a.total)
        )
      }
    }

    // Today's prompts (canonical — same for everyone)
    const { data: todayPrompts } = await supabase
      .from('prompts')
      .select('id, prompt_text, krillion_prompt_id')
      .eq('prompt_date', gameDate)
      .order('krillion_prompt_id')

    const promptIds = (todayPrompts ?? []).map((p: any) => p.id as string)
    setTodayPromptId(promptIds[0] ?? null)

    // This group's room for today (used for navigation)
    const foundTodayRoom = (roomRows ?? []).find((r: Room) => r.prompt_date === gameDate) ?? null
    setTodayRoom(foundTodayRoom)

    if (promptIds.length === 0 || memberUserIds.length === 0 || !user) {
      setLoading(false)
      return
    }

    // All rooms across all groups that used today's prompts
    const { data: allTodayRooms } = await supabase
      .from('rooms')
      .select('id')
      .eq('prompt_date', gameDate)

    const allTodayRoomIds = (allTodayRooms ?? []).map((r: any) => r.id as string)

    if (allTodayRoomIds.length === 0) {
      setLoading(false)
      return
    }

    // Submissions from any today room, filtered to this group's members
    const { data: subs } = await supabase
      .from('submissions')
      .select('user_id, round, matched_answer, raw_answer, score, users(nickname)')
      .in('room_id', allTodayRoomIds)
      .in('user_id', memberUserIds)

    const subsArr = (subs ?? []) as any[]
    const totalRounds = promptIds.length

    const userSubs = subsArr.filter((s) => s.user_id === user.id)
    const userHasLastRound = userSubs.some((s: any) => s.round === totalRounds)
    setHasPlayedToday(totalRounds > 0 && (userSubs.length >= totalRounds || userHasLastRound))

    const promptMap: Record<string, string> = {}
    for (const p of (todayPrompts ?? []) as any[]) {
      promptMap[p.id] = p.prompt_text ?? ''
    }

    const byUser: Record<string, { nickname: string; total: number; subsByRound: Record<number, { answer: string | null; score: number | null }> }> = {}
    for (const s of subsArr) {
      const uid = s.user_id
      if (!byUser[uid]) byUser[uid] = { nickname: s.users?.nickname ?? '?', total: 0, subsByRound: {} }
      byUser[uid].total += s.score ?? 0
      // Keep first submission per round in case of duplicates
      if (!byUser[uid].subsByRound[s.round]) {
        byUser[uid].subsByRound[s.round] = {
          answer: s.matched_answer ?? s.raw_answer ?? null,
          score: s.score ?? null,
        }
      }
    }

    setTodayPlayers(
      Object.values(byUser)
        .sort((a, b) => b.total - a.total)
        .map(({ nickname, total, subsByRound }) => ({
          nickname,
          total,
          rounds: promptIds.map((pid: string, idx: number) => {
            const roundNum = idx + 1
            const sub = subsByRound[roundNum]
            return {
              promptText: promptMap[pid] ?? `ROUND ${roundNum}`,
              answer: sub?.answer ?? null,
              score: sub?.score ?? null,
            }
          }),
        }))
    )

    setLoading(false)
  }

  async function handleCreateRoom() {
    if (!group || !user || !todayPromptId) return
    setCreating(true)

    const res = await fetch('/api/room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ groupId: group.id, promptId: todayPromptId, mode: 'async', deadline: null, hostId: user.id }),
    })
    setCreating(false)

    if (res.ok) {
      const room = await res.json()
      router.push(`/room/${room.id}`)
    }
  }

  const TIER_COLORS: Record<number, string> = { 10: '#4a7c59', 30: '#4de3ff', 60: '#ff4444', 80: '#b06aff', 100: '#ff5d8f' }

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen p-6 max-w-2xl mx-auto">
      {/* Back nav */}
      <button
        onClick={() => router.push('/groups')}
        style={{
          background: 'none',
          border: 'none',
          fontFamily: 'var(--font-vt323), monospace',
          fontSize: '18px',
          letterSpacing: '0.08em',
          color: '#7d93b8',
          cursor: 'pointer',
          padding: '0 0 20px 0',
          textTransform: 'uppercase',
          display: 'block',
        }}
        className="hover:text-[#4de3ff] transition-colors"
      >
        ← MY GROUPS
      </button>

      {/* Header */}
      <div className="mb-8">
        <h1 className="kp-cyan text-4xl tracking-wider uppercase"
          style={{ textShadow: '0 0 20px #4de3ff4d' }}>
          {group?.name}
        </h1>
      </div>

      {/* Members */}
      <div className="mb-8">
        <p className="kp-drift uppercase tracking-widest text-base mb-3">MEMBERS</p>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <span
              key={m.nickname}
              style={{
                background: '#101d33',
                border: '1px solid #1b3050',
                color: '#e8f1ff',
                fontFamily: 'var(--font-vt323), monospace',
                fontSize: '18px',
                letterSpacing: '0.06em',
                padding: '4px 12px 3px',
                textTransform: 'uppercase',
              }}
            >
              {m.nickname}
            </span>
          ))}
        </div>
      </div>

      {/* Today's game panel */}
      {hasPlayedToday ? (
        <div className="mb-8" style={{ background: '#050a14', boxShadow: '0 0 0 1px #1b3050' }}>
          <div className="px-4 pt-4 pb-3">
            <p className="kp-foam uppercase tracking-wider text-xl">TODAY'S GAME</p>
          </div>
          {(() => {
            // Build columns: played members sorted by score desc, then non-players
            const playedSet = new Set(todayPlayers.map(p => p.nickname.toLowerCase()))
            const columns = [
              ...todayPlayers.map(p => ({ ...p, played: true as const })),
              ...members
                .filter(m => !playedSet.has(m.nickname.toLowerCase()))
                .map(m => ({ nickname: m.nickname, total: 0, rounds: [] as TodayPlayer['rounds'], played: false as const })),
            ]
            const numRounds = todayPlayers[0]?.rounds.length ?? 0

            const stickyCell: React.CSSProperties = {
              position: 'sticky',
              left: 0,
              zIndex: 1,
              whiteSpace: 'nowrap',
              boxShadow: '1px 0 0 #1b3050',
              borderBottom: '1px solid #1b3050',
              fontFamily: 'var(--font-vt323), monospace',
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
            }

            return (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--font-vt323), monospace', tableLayout: 'auto' }}>
                  <thead>
                    <tr style={{ background: '#0b1526' }}>
                      <th style={{ ...stickyCell, zIndex: 2, background: '#0b1526', color: '#7d93b8', fontSize: '14px', letterSpacing: '0.08em', padding: '8px 16px 8px 12px', textAlign: 'left', minWidth: '80px' }} />
                      {columns.map((col, ci) => {
                        const isMe = col.nickname === user?.nickname
                        return (
                          <th key={col.nickname} style={{
                            color: isMe ? '#4de3ff' : (col.played ? '#e8f1ff' : '#7d93b8'),
                            textTransform: 'uppercase',
                            letterSpacing: '0.08em',
                            fontSize: '14px',
                            padding: '8px 16px 8px 12px',
                            textAlign: 'left',
                            borderBottom: '1px solid #1b3050',
                            whiteSpace: 'nowrap',
                            minWidth: '130px',
                            textShadow: isMe ? '0 0 12px #4de3ff60' : undefined,
                          }}>
                            {col.played ? `#${ci + 1} ` : ''}{col.nickname}
                          </th>
                        )
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {/* TOTAL row */}
                    <tr style={{ background: '#0d1829' }}>
                      <td style={{ ...stickyCell, background: '#0d1829', color: '#7d93b8', fontSize: '14px', padding: '10px 16px 10px 12px' }}>
                        TOTAL
                      </td>
                      {columns.map((col) => (
                        <td key={col.nickname} style={{ color: col.played ? '#4de3ff' : '#3a4a60', fontSize: '20px', letterSpacing: '0.05em', padding: '10px 16px 10px 12px', whiteSpace: 'nowrap', borderBottom: '1px solid #1b3050' }}>
                          {col.played ? col.total : '—'}
                        </td>
                      ))}
                    </tr>
                    {/* One row per prompt */}
                    {Array.from({ length: numRounds }).map((_, ri) => (
                      <tr key={ri} style={{ background: ri % 2 === 0 ? '#101d33' : '#0d1829' }}>
                        <td style={{ ...stickyCell, background: ri % 2 === 0 ? '#101d33' : '#0d1829', color: '#7d93b8', fontSize: '14px', padding: '8px 16px 8px 12px' }}>
                          P{ri + 1}
                        </td>
                        {columns.map((col) => {
                          const round = col.rounds[ri]
                          const pts = round?.score != null ? (TIER_POINTS[round.score] ?? round.score) : null
                          const label = pts !== null ? (TIER_LABELS[pts] ?? '') : null
                          const tierColor = pts !== null ? (TIER_COLORS[pts] ?? '#7d93b8') : '#7d93b8'
                          return (
                            <td key={col.nickname} style={{ padding: '8px 16px 8px 12px', borderBottom: '1px solid #1b3050', verticalAlign: 'top', minWidth: '130px' }}>
                              {col.played ? (
                                <>
                                  <div style={{ color: '#e8f1ff', fontSize: '18px', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
                                    {round?.answer ?? '—'}
                                  </div>
                                  {pts !== null && (
                                    <div style={{ color: tierColor, fontSize: '14px', letterSpacing: '0.05em', textTransform: 'uppercase', whiteSpace: 'nowrap', marginTop: '2px' }}>
                                      +{pts} {(label ?? '').toUpperCase()}
                                    </div>
                                  )}
                                </>
                              ) : (
                                <div style={{ color: '#3a4a60', fontSize: '18px' }}>—</div>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })()}
        </div>
      ) : todayPromptId ? (
        <div className="kp-panel p-5 mb-8">
          <p className="kp-foam uppercase tracking-wider text-xl mb-4">TODAY'S GAME</p>
          <button
            className="kp-btn-pink"
            onClick={todayRoom ? () => router.push(`/room/${todayRoom.id}`) : handleCreateRoom}
            disabled={creating}
          >
            {creating ? 'STARTING...' : 'BEGIN DESCENT'}
          </button>
        </div>
      ) : (
        <div className="kp-panel p-5 mb-8">
          <p className="kp-drift uppercase tracking-wider text-lg">
            TODAY'S PROMPTS HAVEN'T BEEN FETCHED YET. CHECK BACK AFTER 5AM UTC.
          </p>
        </div>
      )}

      {/* Leaderboard — only shown after completing today's dive */}
      {hasPlayedToday && leaderboard.length > 0 && (
        <div className="mb-8">
          <p className="kp-drift uppercase tracking-widest text-base mb-3">LEADERBOARD</p>
          <div className="flex flex-col gap-2">
            {leaderboard.map(({ nickname, total, games }, i) => (
              <div
                key={nickname}
                className="flex items-center justify-between px-4 py-3"
                style={{
                  background: '#101d33',
                  boxShadow: nickname === user?.nickname
                    ? '0 0 0 1px #4de3ff60, inset 0 0 10px #4de3ff10'
                    : '0 0 0 1px #1b3050',
                }}
              >
                <div className="flex items-center gap-3">
                  <span className="kp-drift text-xl" style={{ minWidth: '20px' }}>{i + 1}</span>
                  <div>
                    <p className="uppercase tracking-wider text-xl">{nickname}</p>
                    <p className="kp-drift text-base">{games} GAME{games !== 1 ? 'S' : ''}</p>
                  </div>
                </div>
                <span className="kp-pink text-2xl">{total} PTS</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Past games */}
      {rooms.filter((r) => r.prompt_date !== getGameDate()).length > 0 && (
        <div>
          <p className="kp-drift uppercase tracking-widest text-base mb-3">PAST GAMES</p>
          <div className="flex flex-col gap-2">
            {rooms.filter((r) => r.prompt_date !== getGameDate()).map((r) => (
              <button
                key={r.id}
                onClick={() => router.push(`/room/${r.id}`)}
                className="flex justify-between items-center px-4 py-3 text-left"
                style={{
                  background: '#101d33',
                  boxShadow: '0 0 0 1px #1b3050',
                  fontFamily: 'var(--font-vt323), monospace',
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'box-shadow 0.15s',
                  width: '100%',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.boxShadow = '0 0 0 1px #4de3ff40')}
                onMouseLeave={(e) => (e.currentTarget.style.boxShadow = '0 0 0 1px #1b3050')}
              >
                <span className="kp-foam tracking-wider text-lg uppercase">
                  {new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()}
                </span>
                <span
                  className="text-base tracking-wider uppercase px-2 py-1"
                  style={{
                    background: r.status === 'revealed' ? '#0d2a1a' : r.status === 'active' ? '#0a1a2e' : '#1a1a2e',
                    color: r.status === 'revealed' ? '#4de3ff' : r.status === 'active' ? '#ff5d8f' : '#7d93b8',
                    boxShadow: r.status === 'revealed' ? '0 0 0 1px #4de3ff40' : r.status === 'active' ? '0 0 0 1px #ff5d8f40' : '0 0 0 1px #1b3050',
                  }}
                >
                  {r.status.toUpperCase()}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </main>
  )
}

export default function GroupPage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    }>
      <GroupPageInner />
    </Suspense>
  )
}
