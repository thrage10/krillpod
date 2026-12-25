'use client'

/**
 * Group Detail screen — one group's home page.
 * Route: /group/[inviteCode]  (this URL is the shareable invite link)
 * Shows TODAY'S GAME results, the member list, and the button to start
 * today's dive. Dives belong to players, so this is a view of its members' dives.
 */

import { Suspense } from 'react'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser } from '@/lib/identity'
import { getGameDate } from '@/lib/game-date'
import type { Group } from '@/lib/types'
import { TIER_POINTS, TIER_LABELS } from '@/lib/types'
import KrillLogo from '@/components/KrillLogo'

type TodayPlayer = {
  nickname: string
  userId: string
  total: number
  rounds: { promptText: string; answer: string | null; score: number | null }[]
}

const TIER_COLORS: Record<number, string> = { 10: '#4a7c59', 30: '#4de3ff', 60: '#ff4444', 85: '#b06aff', 100: '#ff5d8f' }

// The group's game recap table: rows = players (sorted by total desc) then the
// group's non-players, columns = each prompt with the player's answer + tier.
// Used for TODAY'S GAME and for any past day's recap opened from PAST GAMES —
// so every group member can see the whole group's game for that day, whether or
// not they personally dived. Frozen player + TOTAL columns; a merged "[score]
// name" column on mobile, split player/TOTAL on desktop (toggled with Tailwind
// hidden/lg:table-cell, no JS). border-collapse must be `separate` for sticky
// cells to work in Safari/Chrome; fixed widths give known `left`s.
function GameRecapTable({
  title,
  players,
  members,
  currentNickname,
  onOpenRow,
  fallbackRounds,
}: {
  title: string
  players: TodayPlayer[]
  members: { nickname: string }[]
  currentNickname: string | undefined
  onOpenRow: (userId: string) => void
  fallbackRounds?: number
}) {
  // Rows = players sorted by total desc, then non-players; cols = prompts
  const playedSet = new Set(players.map(p => p.nickname.toLowerCase()))
  const rows = [
    ...players.map(p => ({ ...p, played: true as const })),
    ...members
      .filter(m => !playedSet.has(m.nickname.toLowerCase()))
      .map(m => ({ nickname: m.nickname, userId: '', total: 0, rounds: [] as TodayPlayer['rounds'], played: false as const })),
  ]
  // Prefer the played rows' round count; fall back to the day's prompt count so
  // the columns still render when no group member dived that day.
  const numRounds = players[0]?.rounds.length ?? fallbackRounds ?? 0

  const NAME_W = 124
  const TOTAL_W = 72
  const MERGED_W = 104

  return (
    <div className="mb-8 max-w-4xl lg:max-w-6xl mx-auto" style={{ background: '#050a14', boxShadow: '0 0 0 1px #1b3050' }}>
      <div className="px-4 pt-4 pb-3">
        <p className="kp-foam uppercase tracking-wider text-xl">{title}</p>
      </div>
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
                <div style={{ boxSizing: 'border-box', width: TOTAL_W, padding: '8px 12px', textAlign: 'right', color: '#ff5d8f', fontSize: '14px', letterSpacing: '0.08em', textTransform: 'uppercase', textShadow: '0 0 10px #ff5d8f60', whiteSpace: 'nowrap' }}>TOTAL</div>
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
              const isMe = row.nickname === currentNickname
              const rowBg = isMe ? '#0d1f2e' : ri % 2 === 0 ? '#101d33' : '#0d1829'
              const nameColor = isMe ? '#4de3ff' : (row.played ? '#e8f1ff' : '#7d93b8')
              const onOpen = row.played ? () => onOpenRow(row.userId) : undefined
              return (
                <tr key={row.nickname} style={{ background: rowBg, boxShadow: isMe ? 'inset 0 0 0 1px #4de3ff20' : undefined }}>
                  {/* mobile: merged "[score] name" */}
                  <td
                    className="lg:hidden"
                    style={{ position: 'sticky', left: 0, zIndex: 1, padding: 0, background: rowBg, borderBottom: '1px solid #1b3050', boxShadow: '2px 0 0 #1b3050', cursor: onOpen ? 'pointer' : undefined }}
                    onClick={onOpen}
                  >
                    <div style={{ boxSizing: 'border-box', width: MERGED_W, padding: '8px 12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: nameColor, fontSize: '15px', letterSpacing: '0.03em', textTransform: 'uppercase', textShadow: isMe ? '0 0 10px #4de3ff60' : undefined }}>
                      {row.played && <span style={{ color: '#ff5d8f' }}>[{row.total}] </span>}{row.nickname}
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
                    <div style={{ boxSizing: 'border-box', width: TOTAL_W, padding: '8px 12px', textAlign: 'right', color: row.played ? '#ff5d8f' : '#3a4a60', fontSize: '20px', whiteSpace: 'nowrap' }}>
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
    </div>
  )
}

// The members' dives for one day, best first.
async function fetchDay(date: string, memberIds: string[]): Promise<{ numRounds: number; players: TodayPlayer[] }> {
  const supabase = createClient()
  const [{ data: prompts }, { data: subs }] = await Promise.all([
    supabase.from('prompts').select('prompt_text').eq('prompt_date', date).order('krillion_prompt_id'),
    supabase
      .from('submissions')
      .select('user_id, round, matched_answer, raw_answer, score, users(nickname)')
      .eq('prompt_date', date)
      .in('user_id', memberIds),
  ])
  const rounds = (prompts ?? []).map(p => ({ promptText: p.prompt_text as string, answer: null, score: null }))

  const players: Record<string, TodayPlayer> = {}
  for (const s of (subs ?? []) as any[]) {
    const p = (players[s.user_id] ??= { nickname: s.users?.nickname ?? '?', userId: s.user_id, total: 0, rounds: [...rounds] })
    p.total += s.score ?? 0
    p.rounds[s.round - 1] = { ...p.rounds[s.round - 1], answer: s.matched_answer ?? s.raw_answer ?? null, score: s.score ?? null }
  }
  return { numRounds: rounds.length, players: Object.values(players).sort((a, b) => b.total - a.total) }
}

const MAX_PAST_GAMES = 10

function GroupDetailScreen() {
  const { inviteCode } = useParams<{ inviteCode: string }>()
  const router = useRouter()
  const [group, setGroup] = useState<Group | null>(null)
  const [members, setMembers] = useState<{ nickname: string }[]>([])
  const [pastDates, setPastDates] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [hasPromptsToday, setHasPromptsToday] = useState(false)
  const [hasPlayedToday, setHasPlayedToday] = useState(false)
  const [todayPlayers, setTodayPlayers] = useState<TodayPlayer[]>([])
  const [logbook, setLogbook] = useState<{ nickname: string; dives: number; avgScore: number }[]>([])
  // Past-game recap (opened from PAST GAMES): the whole group's table for a
  // prior day, viewable by any member regardless of whether they dived.
  const [memberUserIds, setMemberUserIds] = useState<string[]>([])
  const [selectedPastDate, setSelectedPastDate] = useState<string | null>(null)
  const [pastPlayers, setPastPlayers] = useState<TodayPlayer[]>([])
  const [pastNumRounds, setPastNumRounds] = useState(0)
  const [pastLoading, setPastLoading] = useState(false)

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
    setMemberUserIds(memberUserIds)

    const gameDate = getGameDate()
    const [today, { data: dives }] = await Promise.all([
      fetchDay(gameDate, memberUserIds),
      supabase
        .from('dives')
        .select('user_id, prompt_date, total, rounds')
        .in('user_id', memberUserIds)
        .order('prompt_date', { ascending: false }),
    ])

    setHasPromptsToday(today.numRounds > 0)
    setTodayPlayers(today.players)
    // Any answer at all means today's dive is used up, even if some rounds timed out.
    setHasPlayedToday(today.players.some(p => p.userId === user?.id))

    // Lifetime logbook. A dive still in progress would drag its player's average down.
    const finished = (dives ?? []).filter(d => d.prompt_date < gameDate || d.rounds >= today.numRounds)
    setLogbook(
      (memberRows ?? []).flatMap((r: any) => {
        const totals = finished.filter(d => d.user_id === r.user_id).map(d => d.total as number)
        if (totals.length === 0) return []
        const avg = totals.reduce((a, b) => a + b, 0) / totals.length
        return [{ nickname: (r.users?.nickname ?? '?') as string, dives: totals.length, avgScore: Math.round(avg * 10) / 10 }]
      }).sort((a, b) => b.avgScore - a.avgScore)
    )

    const dates = [...new Set((dives ?? []).map(d => d.prompt_date as string))]
    setPastDates(dates.filter(d => d < gameDate).slice(0, MAX_PAST_GAMES))

    setLoading(false)
  }

  async function loadPastGame(date: string) {
    setSelectedPastDate(date)
    setPastLoading(true)
    setPastPlayers([])
    const day = await fetchDay(date, memberUserIds)
    setPastNumRounds(day.numRounds)
    setPastPlayers(day.players)
    setPastLoading(false)
  }

  const openDive = (date: string, userId?: string) =>
    router.push(`/dive/${date}?group=${inviteCode}${userId ? `&player=${userId}` : ''}`)

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    )
  }

  // Past-game recap view — the whole group's table for a prior day, open to
  // every member whether or not they personally dived that day.
  if (selectedPastDate) {
    const dateLabel = new Date(selectedPastDate + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()
    return (
      <main className="min-h-screen p-6">
        <div className="max-w-md mx-auto">
          <button
            onClick={() => { setSelectedPastDate(null); setPastPlayers([]) }}
            style={{
              background: 'none', border: 'none', fontFamily: 'var(--font-vt323), monospace',
              fontSize: '18px', letterSpacing: '0.08em', color: '#7d93b8', cursor: 'pointer',
              padding: '0 0 20px 0', textTransform: 'uppercase', display: 'block',
            }}
            className="hover:text-[#4de3ff] transition-colors"
          >
            ← BACK TO {(group?.name ?? 'GROUP').toUpperCase()}
          </button>
          <div className="text-center mb-8 mt-2">
            <h1 className="kp-title text-4xl sm:text-6xl mb-2">PAST GAME</h1>
            <h2 className="kp-cyan text-2xl tracking-wider uppercase" style={{ textShadow: '0 0 20px #4de3ff4d' }}>
              {dateLabel}
            </h2>
          </div>
        </div>
        {pastLoading ? (
          <p className="kp-drift tracking-widest uppercase text-center">LOADING...</p>
        ) : pastPlayers.length === 0 ? (
          <div className="max-w-md mx-auto">
            <p className="kp-drift uppercase tracking-wider text-lg text-center">
              NO DIVES RECORDED FOR THIS GAME.
            </p>
          </div>
        ) : (
          <GameRecapTable
            title={dateLabel}
            players={pastPlayers}
            members={members}
            currentNickname={user?.nickname}
            onOpenRow={(userId) => openDive(selectedPastDate, userId)}
            fallbackRounds={pastNumRounds}
          />
        )}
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

      </div>

      {/* Today's game panel — same narrow width as the rest on mobile (table
          scrolls with frozen player + TOTAL columns); on desktop (lg+) a wide
          centered container where the whole table fits with no scroll at all
          (see .kp-today-* rules in globals.css). */}
      {hasPlayedToday ? (
        <GameRecapTable
          title="TODAY'S GAME"
          players={todayPlayers}
          members={members}
          currentNickname={user?.nickname}
          onOpenRow={(userId) => openDive(getGameDate(), userId)}
        />
      ) : hasPromptsToday ? (
        <div className="kp-panel p-5 mb-8 max-w-md mx-auto">
          <p className="kp-foam uppercase tracking-wider text-xl mb-4">TODAY'S GAME</p>
          <button
            className="kp-btn-pink"
            onClick={() => openDive(getGameDate())}
          >
            BEGIN DESCENT
          </button>
        </div>
      ) : (
        <div className="kp-panel p-5 mb-8 max-w-md mx-auto">
          <p className="kp-drift uppercase tracking-wider text-lg">
            TODAY'S PROMPTS HAVEN'T BEEN FETCHED YET. CHECK BACK IN THE MORNING.
          </p>
        </div>
      )}

      {/* Group members — lifetime stats */}
      {logbook.length > 0 && (
        <div className="max-w-md mx-auto mb-8">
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

      {/* Past games */}
      {pastDates.length > 0 && (
        <div className="max-w-md mx-auto">
          <p className="kp-drift uppercase tracking-widest text-base mb-3">PAST GAMES</p>
          <div className="flex flex-col gap-2">
            {pastDates.map((date) => (
              <button
                key={date}
                onClick={() => loadPastGame(date)}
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
                  {new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase()}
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
