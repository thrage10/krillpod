import { TIER_LABELS, TIER_POINTS } from '@/lib/types'

const TIER_COLORS: Record<number, string> = {
  10: '#4a7c59',
  30: '#4de3ff',
  60: '#ff4444',
  80: '#b06aff',
  100: '#ff5d8f',
}

// 8×8 pixel grids. '#' = filled, '.' = transparent
const ICONS: Record<number, string[]> = {
  // Plankton: round cell organism
  10: [
    '..####..',
    '.######.',
    '########',
    '###..###',
    '###..###',
    '########',
    '.######.',
    '..####..',
  ],
  // Schooler: fish facing right
  30: [
    '.......#',
    '.....###',
    '.#######',
    '########',
    '.#######',
    '.....###',
    '.......#',
    '........',
  ],
  // Rare: diamond / gem
  60: [
    '...##...',
    '..####..',
    '.######.',
    '########',
    '.######.',
    '..####..',
    '...##...',
    '........',
  ],
  // Deep Cut: crown shape
  80: [
    '.#.#.#..',
    '.######.',
    '########',
    '########',
    '########',
    '########',
    '.######.',
    '........',
  ],
  // Krillion: krill silhouette (antennae + curved body)
  100: [
    '#.......',
    '####....',
    '.######.',
    '.#######',
    '..#####.',
    '...###..',
    '....#...',
    '........',
  ],
}

function PixelIcon({ pts, size }: { pts: number; size: number }) {
  const P = Math.round(size * 3)
  const grid = ICONS[pts] ?? ICONS[10]
  const color = TIER_COLORS[pts] ?? '#4a7c59'
  const dim = 8 * P
  return (
    <svg
      width={dim}
      height={dim}
      viewBox={`0 0 ${dim} ${dim}`}
      style={{ display: 'block', imageRendering: 'pixelated', flexShrink: 0 }}
    >
      {grid.map((row, y) =>
        row.split('').map((cell, x) =>
          cell === '#' ? (
            <rect
              key={`${x}-${y}`}
              x={x * P}
              y={y * P}
              width={P}
              height={P}
              fill={color}
            />
          ) : null
        )
      )}
    </svg>
  )
}

export default function TierBadge({
  score,
  size = 1,
  showIcon = true,
  iconOnly = false,
}: {
  score: number
  size?: number
  showIcon?: boolean
  iconOnly?: boolean
}) {
  const pts = TIER_POINTS[score] ?? score
  const label = TIER_LABELS[score] ?? '???'
  const color = TIER_COLORS[pts] ?? '#7d93b8'
  const fontSize = Math.round(size * 20)
  const labelSize = Math.round(size * 16)

  if (iconOnly) return <PixelIcon pts={pts} size={size} />

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: `${Math.round(size * 6)}px`,
      }}
    >
      {showIcon && <PixelIcon pts={pts} size={size} />}
      <span
        style={{
          fontFamily: 'var(--font-vt323), monospace',
          fontSize: `${fontSize}px`,
          color,
          textShadow: `0 0 10px ${color}80`,
          letterSpacing: '0.04em',
          lineHeight: 1,
        }}
      >
        +{pts}
      </span>
      <span
        style={{
          fontFamily: 'var(--font-vt323), monospace',
          fontSize: `${labelSize}px`,
          color: `${color}cc`,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          lineHeight: 1,
        }}
      >
        {label}
      </span>
    </div>
  )
}
