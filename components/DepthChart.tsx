import TierBadge from '@/components/TierBadge'
import { TIER_COLORS, TIER_POINTS } from '@/lib/types'

// How deep each prompt's answer went.
export default function DepthChart({ scores, title }: { scores: (number | null)[]; title: string }) {
  const MAX_D = 1000
  const H = 170
  const DEPTH_MARKS = [0, 250, 500, 750, 1000]
  return (
    <div style={{ padding: '16px 14px 12px', background: '#101d33', boxShadow: '0 0 0 1px #1b3050', marginBottom: '24px' }}>
      <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '13px', color: '#7d93b8', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '10px' }}>{title}</div>
      <div style={{ display: 'flex' }}>
        {/* Y-axis labels */}
        <div style={{ width: '38px', flexShrink: 0, position: 'relative', height: H + 22 }}>
          {DEPTH_MARKS.map(d => (
            <div key={d} style={{ position: 'absolute', top: (d / MAX_D) * H - 5, right: 3, fontFamily: 'monospace', fontSize: '9px', color: '#7d93b870', textAlign: 'right', lineHeight: 1, whiteSpace: 'nowrap' }}>
              {d === 0 ? '0m' : `-${d}m`}
            </div>
          ))}
        </div>
        {/* Chart area */}
        <div style={{ flex: 1, position: 'relative' }}>
          {/* Ocean background */}
          <div style={{ position: 'absolute', inset: `0 0 22px 0`, background: 'linear-gradient(to bottom, #0a1a30 0%, #050a14 100%)', opacity: 0.6 }} />
          {/* Horizontal depth lines */}
          {DEPTH_MARKS.map(d => (
            <div key={d} style={{ position: 'absolute', top: (d / MAX_D) * H, left: 0, right: 0, height: '1px', background: d === 0 ? '#4de3ff30' : 'none', borderTop: d > 0 ? '1px dashed #4de3ff14' : 'none', zIndex: 1 }} />
          ))}
          {/* Columns */}
          <div style={{ display: 'flex', height: H, position: 'relative', zIndex: 2 }}>
            {scores.map((score, i) => {
              const pts = TIER_POINTS[score ?? 0] ?? 0
              const depthM = pts * 10
              const cy = (depthM / MAX_D) * H
              const tc = TIER_COLORS[pts] ?? '#1b3050'
              return (
                <div key={i} style={{ flex: 1, position: 'relative' }}>
                  {pts > 0 ? (
                    <>
                      <div style={{ position: 'absolute', left: '50%', top: 0, width: '1px', height: Math.max(2, cy - 10), background: tc, opacity: 0.5, transform: 'translateX(-50%)' }} />
                      <div style={{ position: 'absolute', left: '50%', top: cy, transform: 'translate(-50%, -50%)' }}>
                        <TierBadge score={pts} size={0.75} iconOnly />
                      </div>
                    </>
                  ) : (
                    // Score 0: never left the surface — show the skull at the top.
                    <div style={{ position: 'absolute', left: '50%', top: 0, transform: 'translate(-50%, -50%)' }}>
                      <TierBadge score={0} size={0.75} iconOnly />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {/* Round numbers */}
          <div style={{ display: 'flex', paddingTop: '6px', position: 'relative', zIndex: 2 }}>
            {scores.map((_, i) => (
              <div key={i} style={{ flex: 1, textAlign: 'center', fontFamily: 'var(--font-vt323), monospace', fontSize: '12px', color: '#7d93b8' }}>{i + 1}</div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
