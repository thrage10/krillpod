import TierBadge from '@/components/TierBadge'
import { MISS_COLOR, TIER_COLORS, TIER_POINTS } from '@/lib/types'

// `scores` is keyed by round. A round that's missing hasn't been reached; null is a miss.
export type PodRow = { userId: string; nickname: string; scores: Record<number, number | null> }

const totalOf = (row: PodRow) => Object.values(row.scores).reduce<number>((sum, s) => sum + (s ?? 0), 0)

// The pod's dive so far: a row per player, a column per prompt, best total first.
export default function PodGrid({ rows, rounds, myUserId }: { rows: PodRow[]; rounds: number; myUserId: string | undefined }) {
  const columns = Array.from({ length: rounds }, (_, i) => i + 1)
  const cell = { padding: '6px 0 4px', textAlign: 'center', lineHeight: 1 } as const
  const heading = { ...cell, fontSize: '13px', fontWeight: 400, color: '#7d93b8', borderBottom: '1px solid #1b3050' } as const

  return (
    <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', background: '#080f1e', boxShadow: '0 0 0 1px #1b3050', fontFamily: 'var(--font-vt323), monospace' }}>
      <thead>
        <tr>
          <th style={{ ...heading, width: '24%', textAlign: 'left', paddingLeft: '12px', fontSize: '12px', letterSpacing: '0.12em' }}>POD</th>
          {columns.map(round => <th key={round} style={heading}>{round}</th>)}
          <th style={{ ...heading, width: '13%', textAlign: 'right', paddingRight: '12px' }}>PTS</th>
        </tr>
      </thead>
      <tbody>
        {[...rows].sort((a, b) => totalOf(b) - totalOf(a)).map((row, i) => {
          const isMe = row.userId === myUserId
          return (
            <tr key={row.userId} style={{ background: isMe ? '#0d2234' : undefined, borderTop: i > 0 ? '1px solid #1b3050' : undefined }}>
              <td style={{ ...cell, textAlign: 'left', paddingLeft: '12px', fontSize: '15px', color: isMe ? '#4de3ff' : '#e8f1ff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {row.nickname.toUpperCase()}
              </td>
              {columns.map(round => {
                const score = row.scores[round]
                if (score === undefined) return <td key={round} style={{ ...cell, color: '#2b4468' }}>·</td>
                const pts = TIER_POINTS[score ?? 0] ?? 0
                return (
                  <td key={round} style={cell}>
                    <div style={{ display: 'flex', justifyContent: 'center' }}><TierBadge score={pts} size={0.375} iconOnly /></div>
                    <div style={{ marginTop: '2px', fontSize: '14px', color: TIER_COLORS[pts] ?? MISS_COLOR }}>+{pts}</div>
                  </td>
                )
              })}
              <td style={{ ...cell, textAlign: 'right', paddingRight: '12px', fontSize: '18px', color: '#ff5d8f' }}>{totalOf(row)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
