import type { ReactNode } from 'react'
import KrillionMark from '@/components/KrillionMark'
import type { Day, DayPlayer } from '@/lib/day'
import { TIER_COLORS, TIER_LABELS, TIER_POINTS } from '@/lib/types'

// The group's game recap table: rows = players (sorted by total desc) then the
// group's non-players, columns = each prompt with the player's answer + tier.
// Tapping a player shows their dive further down the page. Frozen player + TOTAL columns; a merged "[score]
// name" column on mobile, split player/TOTAL on desktop (toggled with Tailwind
// hidden/lg:table-cell, no JS). border-collapse must be `separate` for sticky
// cells to work in Safari/Chrome; fixed widths give known `left`s.
export default function ScoreTable({ title, day, members, myUserId, krillionUserIds, selectedId, onSelect, action }: {
  title: string
  day: Day
  members: { userId: string; nickname: string }[]
  myUserId: string | undefined
  /** Members who have ever scored a Krillion (+100) — get the gold krill beside their name. */
  krillionUserIds: Set<string>
  selectedId: string | undefined
  onSelect: (userId: string) => void
  /** Sits at the other end of the title's line. */
  action?: ReactNode
}) {
  const played = new Set(day.players.map(p => p.userId))
  const rows = [
    ...day.players.map(p => ({ ...p, played: true })),
    ...members.filter(m => !played.has(m.userId)).map(m => ({ ...m, total: 0, rounds: [] as DayPlayer['rounds'], played: false })),
  ]
  const numRounds = day.prompts.length

  const NAME_W = 124
  const TOTAL_W = 72
  const MERGED_W = 104

  return (
    <div className="kp-column mb-8 lg:max-w-6xl">
      <div className="flex justify-between mb-3">
        <p className="kp-drift uppercase tracking-widest text-base">{title}</p>
        {action}
      </div>
      <div style={{ background: '#050a14', boxShadow: '0 0 0 1px #1b3050' }}>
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
              const isMe = row.userId === myUserId
              const rowBg = row.userId === selectedId ? '#16304a' : isMe ? '#0d1f2e' : ri % 2 === 0 ? '#101d33' : '#0d1829'
              const nameColor = isMe ? '#4de3ff' : (row.played ? '#e8f1ff' : '#7d93b8')
              const onOpen = row.played ? () => onSelect(row.userId) : undefined
              return (
                <tr key={row.userId} style={{ background: rowBg, boxShadow: isMe ? 'inset 0 0 0 1px #4de3ff20' : undefined }}>
                  {/* mobile: merged "[score] name" */}
                  <td
                    className="lg:hidden"
                    style={{ position: 'sticky', left: 0, zIndex: 1, padding: 0, background: rowBg, borderBottom: '1px solid #1b3050', boxShadow: '2px 0 0 #1b3050', cursor: onOpen ? 'pointer' : undefined }}
                    onClick={onOpen}
                  >
                    <div style={{ boxSizing: 'border-box', width: MERGED_W, padding: '8px 12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: nameColor, fontSize: '15px', letterSpacing: '0.03em', textTransform: 'uppercase', textShadow: isMe ? '0 0 10px #4de3ff60' : undefined }}>
                      {row.played && <span style={{ color: '#ff5d8f' }}>[{row.total}] </span>}{row.nickname}{krillionUserIds.has(row.userId) && <KrillionMark size={0.34} />}
                    </div>
                  </td>
                  {/* desktop: player */}
                  <td
                    className="hidden lg:table-cell"
                    style={{ position: 'sticky', left: 0, zIndex: 1, padding: 0, background: rowBg, borderBottom: '1px solid #1b3050', cursor: onOpen ? 'pointer' : undefined }}
                    onClick={onOpen}
                  >
                    <div style={{ boxSizing: 'border-box', width: NAME_W, padding: '8px 12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: nameColor, fontSize: '16px', letterSpacing: '0.07em', textTransform: 'uppercase', textShadow: isMe ? '0 0 10px #4de3ff60' : undefined }}>
                      {row.played ? `#${ri + 1} ` : ''}{row.nickname}{krillionUserIds.has(row.userId) && <KrillionMark size={0.34} />}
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
                      <td key={ci} className="kp-today-cell" onClick={onOpen} style={{ cursor: onOpen ? 'pointer' : undefined, padding: '8px 12px', borderBottom: '1px solid #1b3050', verticalAlign: 'top' }}>
                        {row.played ? (
                          <>
                            <div style={{ color: '#e8f1ff', fontSize: '16px', textTransform: 'uppercase', letterSpacing: '0.04em', overflowWrap: 'break-word' }}>{round?.answer || '—'}</div>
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
    </div>
  )
}
