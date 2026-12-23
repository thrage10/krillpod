'use client'

/**
 * Group Detail screen — one group's home page.
 * Route: /group/[inviteCode]  (this URL is the shareable invite link)
 * Shows TODAY'S GAME results, the member list, and the button to start or
 * continue today's room for this group.
 */

import { Suspense } from 'react'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser } from '@/lib/identity'
import { getGameDate } from '@/lib/game-date'
import type { Group, Room } from '@/lib/types'
import { TIER_POINTS, TIER_LABELS } from '@/lib/types'
import KrillLogo from '@/components/KrillLogo'

type TodayPlayer = {
  nickname: string
  userId: string
  total: number
  roomId: string | null
  rounds: { promptText: string; answer: string | null; score: number | null }[]
}

function GroupDetailScreen() {
  const { inviteCode } = useParams<{ inviteCode: string }>()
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
  const [logbook, setLogbook] = useState<{ nickname: string; dives: number; avgScore: number }[]>([])

  const user = getLocalUser()

  useEffect(() => {
    if (!user) { router.push('/'); return }
    loadGroup()
  }, [inviteCode])

  async function loadGroup() {
    const supabase = createClient()

    const { data: g } = await supabase
      .from('groups')
      .select()
      .eq('invite_code', inviteCode)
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

      // Lifetime logbook
      const { data: allRevealedRooms } = await supabase
        .from('rooms')
        .select('id, prompt_date')
        .eq('status', 'revealed')

      const allRevealedRoomIds = (allRevealedRooms ?? []).map((r: any) => r.id as string)
      const roomDateMap: Record<string, string> = {}
      for (const r of (allRevealedRooms ?? []) as any[]) {
        roomDateMap[r.id] = r.prompt_date
      }

      if (allRevealedRoomIds.length > 0) {
        const { data: lifetimeSubs } = await supabase
          .from('submissions')
          .select('user_id, score, room_id')
          .in('user_id', memberUserIds)
          .in('room_id', allRevealedRoomIds)

        const nicknameMap: Record<string, string> = {}
        for (const r of (memberRows ?? []) as any[]) {
          nicknameMap[r.user_id] = r.users?.nickname ?? '?'
        }

        const userDateTotals: Record<string, Record<string, number>> = {}
        for (const s of (lifetimeSubs ?? []) as any[]) {
          const uid = s.user_id
          const date = roomDateMap[s.room_id]
          if (!date) continue
          if (!userDateTotals[uid]) userDateTotals[uid] = {}
          userDateTotals[uid][date] = (userDateTotals[uid][date] ?? 0) + (TIER_POINTS[s.score ?? 0] ?? (s.score ?? 0))
        }

        setLogbook(
          Object.entries(userDateTotals).map(([uid, dateTotals]) => {
            const dives = Object.keys(dateTotals).length
            const total = Object.values(dateTotals).reduce((a, b) => a + b, 0)
            return {
              nickname: nicknameMap[uid] ?? '?',
              dives,
              avgScore: dives > 0 ? Math.round((total / dives) * 10) / 10 : 0,
            }
          }).sort((a, b) => b.avgScore - a.avgScore)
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
      .select('user_id, round, matched_answer, raw_answer, score, room_id, users(nickname)')
      .in('room_id', allTodayRoomIds)
      .in('user_id', memberUserIds)

    const subsArr = (subs ?? []) as any[]
    const totalRounds = promptIds.length

    // "Played today" = participated in today's dive at all. A dive where the player
    // timed out one or more rounds (including the LAST round) leaves fewer than
    // totalRounds submission rows and may have no row for the final round — so
    // counting rows or requiring the last round wrongly shows BEGIN DESCENT for
    // someone who already used their daily dive. This matches how todayPlayers
    // (the TODAY'S GAME rows) is built: anyone with a submission is a player.
    const userSubs = subsArr.filter((s) => s.user_id === user.id)
    setHasPlayedToday(userSubs.length > 0)

    const promptMap: Record<string, string> = {}
    for (const p of (todayPrompts ?? []) as any[]) {
      promptMap[p.id] = p.prompt_text ?? ''
    }

    const byUser: Record<string, { nickname: string; userId: string; total: number; roomId: string | null; subsByRound: Record<number, { answer: string | null; score: number | null }> }> = {}
    for (const s of subsArr) {
      const uid = s.user_id
      if (!byUser[uid]) byUser[uid] = { nickname: s.users?.nickname ?? '?', userId: uid, total: 0, roomId: s.room_id ?? null, subsByRound: {} }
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
        .map(({ nickname, userId, total, roomId, subsByRound }) => ({
          nickname,
          userId,
          total,
          roomId,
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
      body: JSON.stringify({ groupId: group.id, promptId: todayPromptId, mode: 'async', hostId: user.id }),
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
    <main className="min-h-screen p-6">
      {/* Everything except TODAY'S GAME stays a fixed narrow column, centered,
          identical on mobile and desktop (matches the groups-list page). */}
      <div className="max-w-md mx-auto">
      {/* Back nav */}
      <button
        onClick={() => router.push('/group')}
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
      <div className="text-center mb-8 mt-2">
        <div className="flex justify-center mb-3">
          <KrillLogo size={1} />
        </div>
        <h1 className="kp-title text-5xl sm:text-7xl mb-2">KRILLPOD</h1>
        <h2 className="kp-cyan text-3xl tracking-wider uppercase"
          style={{ textShadow: '0 0 20px #4de3ff4d' }}>
          {group?.name}
        </h2>
      </div>

      {/* Group members — lifetime stats (top) */}
      {logbook.length > 0 && (
        <div className="mb-8">
          <p className="kp-drift uppercase tracking-widest text-base mb-3">GROUP MEMBERS</p>
          <div style={{ background: '#0b1526', boxShadow: '0 0 0 1px #1b3050', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--font-vt323), monospace' }}>
              <thead>
                <tr style={{ background: '#071020', borderBottom: '1px solid #1b3050' }}>
                  <th style={{ color: '#7d93b8', fontSize: '14px', letterSpacing: '0.08em', padding: '10px 16px', textAlign: 'left', textTransform: 'uppercase' }}>PLAYER</th>
                  <th style={{ color: '#4de3ff', fontSize: '14px', letterSpacing: '0.08em', padding: '10px 16px', textAlign: 'right', textTransform: 'uppercase', textShadow: '0 0 10px #4de3ff60' }}>AVG SCORE</th>
                  <th style={{ color: '#7d93b8', fontSize: '14px', letterSpacing: '0.08em', padding: '10px 16px', textAlign: 'right', textTransform: 'uppercase' }}>DIVES</th>
                </tr>
              </thead>
              <tbody>
                {logbook.map(({ nickname, dives, avgScore }, i) => (
                  <tr key={nickname} style={{ background: nickname === user?.nickname ? '#0d1f2e' : i % 2 === 0 ? '#101d33' : '#0d1829', boxShadow: nickname === user?.nickname ? 'inset 0 0 0 1px #4de3ff30' : undefined }}>
                    <td style={{ color: nickname === user?.nickname ? '#4de3ff' : '#e8f1ff', fontSize: '20px', letterSpacing: '0.07em', padding: '10px 16px', textTransform: 'uppercase', textShadow: nickname === user?.nickname ? '0 0 10px #4de3ff60' : undefined, borderBottom: '1px solid #1b3050' }}>{nickname}</td>
                    <td style={{ color: '#ff5d8f', fontSize: '24px', padding: '10px 16px', textAlign: 'right', textShadow: '0 0 10px #ff5d8f40', borderBottom: '1px solid #1b3050' }}>{avgScore.toFixed(1)}</td>
                    <td style={{ color: '#7d93b8', fontSize: '20px', padding: '10px 16px', textAlign: 'right', borderBottom: '1px solid #1b3050' }}>{dives}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>

      {/* Today's game panel — same narrow width as the rest on mobile (table
          scrolls with frozen player + TOTAL columns); on desktop (lg+) a wide
          centered container where the whole table fits with no scroll at all
          (see .kp-today-* rules in globals.css). */}
      {hasPlayedToday ? (
        <div className="mb-8 max-w-4xl lg:max-w-6xl mx-auto" style={{ background: '#050a14', boxShadow: '0 0 0 1px #1b3050' }}>
          <div className="px-4 pt-4 pb-3">
            <p className="kp-foam uppercase tracking-wider text-xl">TODAY'S GAME</p>
          </div>
          {(() => {
            // Rows = players sorted by total desc, then non-players; cols = prompts
            const playedSet = new Set(todayPlayers.map(p => p.nickname.toLowerCase()))
            const rows = [
              ...todayPlayers.map(p => ({ ...p, played: true as const })),
              ...members
                .filter(m => !playedSet.has(m.nickname.toLowerCase()))
                .map(m => ({ nickname: m.nickname, userId: '', total: 0, roomId: null, rounds: [] as TodayPlayer['rounds'], played: false as const })),
            ]
            const numRounds = todayPlayers[0]?.rounds.length ?? 0

            // Frozen panes. Desktop (lg+): two separate frozen columns — player
            // (col 1) and TOTAL (col 2). Mobile (<lg): those two collapse into a
            // single, ~half-width frozen column reading "[score] name". Both
            // layouts are rendered and toggled with Tailwind hidden/lg:table-cell
            // (no JS, no flash). border-collapse must be `separate` for sticky
            // cells to work in Safari/Chrome; fixed widths give known `left`s.
            const NAME_W = 124
            const TOTAL_W = 72
            const MERGED_W = 104

            return (
              <div className="kp-today-scroll">
                <table className="kp-today-table" style={{ borderCollapse: 'separate', borderSpacing: 0, fontFamily: 'var(--font-vt323), monospace', tableLayout: 'auto' }}>
                  <thead>
                    <tr style={{ background: '#0b1526' }}>
                      {/* mobile: merged score+name column */}
                      <th className="lg:hidden" style={{ position: 'sticky', left: 0, zIndex: 3, padding: 0, background: '#0b1526', borderBottom: '1px solid #1b3050', boxShadow: '2px 0 0 #1b3050' }}>
                        <div style={{ boxSizing: 'border-box', width: MERGED_W, padding: '8px 12px' }} />
                      </th>
                      {/* desktop: player + TOTAL columns */}
                      <th className="hidden lg:table-cell" style={{ position: 'sticky', left: 0, zIndex: 3, padding: 0, background: '#0b1526', borderBottom: '1px solid #1b3050' }}>
                        <div style={{ boxSizing: 'border-box', width: NAME_W, padding: '8px 12px' }} />
                      </th>
                      <th className="hidden lg:table-cell" style={{ position: 'sticky', left: NAME_W, zIndex: 3, padding: 0, background: '#0b1526', borderBottom: '1px solid #1b3050', boxShadow: '2px 0 0 #1b3050' }}>
                        <div style={{ boxSizing: 'border-box', width: TOTAL_W, padding: '8px 12px', textAlign: 'right', color: '#4de3ff', fontSize: '14px', letterSpacing: '0.08em', textTransform: 'uppercase', textShadow: '0 0 10px #4de3ff60', whiteSpace: 'nowrap' }}>TOTAL</div>
                      </th>
                      {Array.from({ length: numRounds }).map((_, ri) => (
                        <th key={ri} style={{ color: '#7d93b8', fontSize: '14px', letterSpacing: '0.08em', padding: '8px 12px', textAlign: 'left', borderBottom: '1px solid #1b3050', whiteSpace: 'nowrap' }}>
                          P{ri + 1}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, ri) => {
                      const isMe = row.nickname === user?.nickname
                      const rowBg = isMe ? '#0d1f2e' : ri % 2 === 0 ? '#101d33' : '#0d1829'
                      const nameColor = isMe ? '#4de3ff' : (row.played ? '#e8f1ff' : '#7d93b8')
                      const onOpen = row.played && row.roomId ? () => router.push(`/room/${row.roomId}?view=${row.userId}`) : undefined
                      return (
                        <tr key={row.nickname} style={{ background: rowBg, boxShadow: isMe ? 'inset 0 0 0 1px #4de3ff20' : undefined }}>
                          {/* mobile: merged "[score] name" */}
                          <td
                            className="lg:hidden"
                            style={{ position: 'sticky', left: 0, zIndex: 1, padding: 0, background: rowBg, borderBottom: '1px solid #1b3050', boxShadow: '2px 0 0 #1b3050', cursor: onOpen ? 'pointer' : undefined }}
                            onClick={onOpen}
                          >
                            <div style={{ boxSizing: 'border-box', width: MERGED_W, padding: '8px 12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: nameColor, fontSize: '15px', letterSpacing: '0.03em', textTransform: 'uppercase', textShadow: isMe ? '0 0 10px #4de3ff60' : undefined }}>
                              {row.played && <span style={{ color: '#4de3ff' }}>[{row.total}] </span>}{row.nickname}
                            </div>
                          </td>
                          {/* desktop: player */}
                          <td
                            className="hidden lg:table-cell"
                            style={{ position: 'sticky', left: 0, zIndex: 1, padding: 0, background: rowBg, borderBottom: '1px solid #1b3050', cursor: onOpen ? 'pointer' : undefined }}
                            onClick={onOpen}
                          >
                            <div style={{ boxSizing: 'border-box', width: NAME_W, padding: '8px 12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: nameColor, fontSize: '16px', letterSpacing: '0.07em', textTransform: 'uppercase', textShadow: isMe ? '0 0 10px #4de3ff60' : undefined }}>
                              {row.played ? `#${ri + 1} ` : ''}{row.nickname}
                            </div>
                          </td>
                          {/* desktop: TOTAL */}
                          <td className="hidden lg:table-cell" style={{ position: 'sticky', left: NAME_W, zIndex: 1, padding: 0, background: rowBg, borderBottom: '1px solid #1b3050', boxShadow: '2px 0 0 #1b3050' }}>
                            <div style={{ boxSizing: 'border-box', width: TOTAL_W, padding: '8px 12px', textAlign: 'right', color: row.played ? '#4de3ff' : '#3a4a60', fontSize: '20px', whiteSpace: 'nowrap' }}>
                              {row.played ? row.total : '—'}
                            </div>
                          </td>
                          {Array.from({ length: numRounds }).map((_, ci) => {
                            const round = row.rounds[ci]
                            const pts = round?.score != null ? (TIER_POINTS[round.score] ?? round.score) : null
                            const label = pts !== null ? (TIER_LABELS[pts] ?? '') : null
                            const tierColor = pts !== null ? (TIER_COLORS[pts] ?? '#7d93b8') : '#7d93b8'
                            return (
                              <td key={ci} className="kp-today-cell" style={{ padding: '8px 12px', borderBottom: '1px solid #1b3050', verticalAlign: 'top' }}>
                                {row.played ? (
                                  <>
                                    <div style={{ color: '#e8f1ff', fontSize: '16px', textTransform: 'uppercase', letterSpacing: '0.04em', overflowWrap: 'break-word' }}>{round?.answer ?? '—'}</div>
                                    {pts !== null && (
                                      <div style={{ color: tierColor, fontSize: '13px', letterSpacing: '0.05em', textTransform: 'uppercase', marginTop: '2px' }}>+{pts} {(label ?? '').toUpperCase()}</div>
                                    )}
                                  </>
                                ) : (
                                  <div style={{ color: '#3a4a60', fontSize: '16px' }}>—</div>
                                )}
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )
          })()}
        </div>
      ) : todayPromptId ? (
        <div className="kp-panel p-5 mb-8 max-w-md mx-auto">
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
        <div className="kp-panel p-5 mb-8 max-w-md mx-auto">
          <p className="kp-drift uppercase tracking-wider text-lg">
            TODAY'S PROMPTS HAVEN'T BEEN FETCHED YET. CHECK BACK IN THE MORNING.
          </p>
        </div>
      )}

      {/* Past games */}
      {rooms.filter((r) => r.prompt_date !== getGameDate()).length > 0 && (
        <div className="max-w-md mx-auto">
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

export default function GroupDetailPage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    }>
      <GroupDetailScreen />
    </Suspense>
  )
}
