import KrillionMark from '@/components/KrillionMark'

export type Member = { userId: string; nickname: string; dives: number; average: number | null; rank?: number }

// Players and their lifetime averages, in the order given: a group's members, or the global leaderboard.
// `pinMe` keeps your row at the edge of the screen while its place in a long list is out of view. Sticky
// cells need `separate` borders, and no `overflow` on anything around the table.
export default function AverageTable({ title, members, myUserId, krillionUserIds, pinMe }: { title: string; members: Member[]; myUserId: string | undefined; krillionUserIds: Set<string>; pinMe?: boolean }) {
  return (
    <div className="mb-8">
      <p className="kp-drift uppercase tracking-widest text-base mb-3">{title}</p>
      <div style={{ background: '#0b1526', boxShadow: '0 0 0 1px #1b3050' }}>
        <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, fontFamily: 'var(--font-vt323), monospace' }}>
          <thead>
            <tr style={{ background: '#071020' }}>
              <th style={{ borderBottom: '1px solid #1b3050', color: '#7d93b8', fontSize: '14px', letterSpacing: '0.08em', padding: '10px 16px', textAlign: 'left', textTransform: 'uppercase' }}>PLAYER</th>
              <th style={{ borderBottom: '1px solid #1b3050', color: '#4de3ff', fontSize: '14px', letterSpacing: '0.08em', padding: '10px 16px', textAlign: 'right', textTransform: 'uppercase', textShadow: '0 0 10px #4de3ff60' }}>AVG SCORE</th>
              <th style={{ borderBottom: '1px solid #1b3050', color: '#7d93b8', fontSize: '14px', letterSpacing: '0.08em', padding: '10px 16px', textAlign: 'right', textTransform: 'uppercase' }}>DIVES</th>
            </tr>
          </thead>
          <tbody>
            {members.map(({ userId, nickname, dives, average, rank }, i) => (
              <tr key={userId} className={pinMe && userId === myUserId ? 'kp-pinned-row' : undefined} style={{ background: userId === myUserId ? '#0d1f2e' : i % 2 === 0 ? '#101d33' : '#0d1829', boxShadow: userId === myUserId ? 'inset 0 0 0 1px #4de3ff30' : undefined }}>
                <td style={{ color: userId === myUserId ? '#4de3ff' : '#e8f1ff', fontSize: '20px', letterSpacing: '0.07em', padding: '10px 16px', textTransform: 'uppercase', textShadow: userId === myUserId ? '0 0 10px #4de3ff60' : undefined, overflowWrap: 'anywhere', borderBottom: '1px solid #1b3050' }}>{rank !== undefined && `#${rank} `}{nickname}{krillionUserIds.has(userId) && <KrillionMark />}</td>
                <td style={{ color: '#ff5d8f', fontSize: '24px', padding: '10px 16px', textAlign: 'right', textShadow: '0 0 10px #ff5d8f40', borderBottom: '1px solid #1b3050' }}>{average === null ? '—' : average.toFixed(1)}</td>
                <td style={{ color: '#7d93b8', fontSize: '20px', padding: '10px 16px', textAlign: 'right', borderBottom: '1px solid #1b3050' }}>{dives}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
