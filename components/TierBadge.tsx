import { TIER_LABELS, TIER_POINTS } from '@/lib/types'

const TIER_COLORS: Record<number, string> = {
  10: '#4a7c59',
  30: '#4de3ff',
  60: '#ff4444',
  80: '#b06aff',
  100: '#ff5d8f',
}

// Per-icon color palettes. '#' always uses tier color; other chars use these; '.' = transparent.
const ICON_PALETTES: Partial<Record<number, Record<string, string>>> = {
  // Plankton — teal flagella, cyan body rim, green interior, orange center, dark eye
  10: {
    T: '#1a9090', // teal flagella / tail
    C: '#7dd8d8', // light cyan body rim
    e: '#0d1a2e', // dark navy eye
    g: '#1e8040', // dark green body fill
    G: '#7ec830', // bright green spot
    Y: '#c8e030', // yellow-green
    o: '#ff9900', // orange center
  },
  // Rare — lobster: dark red accents, orange inside claws
  60: {
    D: '#880000', // dark red (antennae, claw joints)
    o: '#ff8800', // orange (claw interior)
  },
  // Deep Cut — anglerfish: dark purple, lavender highlights, yellow lure, teal glow, dark eye
  80: {
    D: '#4a1a7a', // dark purple (teeth)
    L: '#d8aaff', // lavender highlight (fins, belly)
    e: '#0d0d20', // very dark (eye)
    Y: '#ffdd00', // yellow lure tip
    G: '#55ffcc', // teal lure glow
  },
  // Krillion — gold nautilus: all custom gold tones, no tier pink used
  100: {
    G: '#ffd700', // gold
    g: '#a07000', // dark gold
    L: '#fff5a0', // light gold
    D: '#1a1000', // very dark brown
    o: '#ffaa55', // flesh / body opening
    e: '#0d0d0d', // dark eye
  },
}

// 16×16 pixel grids
const ICONS: Record<number, string[]> = {
  // Plankton: flagellum top-left → oval body → dual tails bottom-right
  10: [
    'T...............',
    '.T..............',
    '..TT............',
    '....T...........',
    '.....CCCC.......',
    '....eCgGgC......',
    '....CGYoGC......',
    '....CGgGCC......',
    '.....CCCC.......',
    '.......T.T......',
    '........T..T....',
    '........T...T...',
    '........T....T..',
    '........T.......',
    '................',
    '................',
  ],
  // Schooler: 3 fish facing right, staggered school formation
  30: [
    '##.####.........',
    '#######.........',
    '##.####.........',
    '................',
    '.....##.####....',
    '.....#######....',
    '.....##.####....',
    '................',
    '##.####.........',
    '#######.........',
    '##.####.........',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  // Rare: lobster top-down — antennae, spread claws with pincers, oval carapace, walking legs, elongated segmented tail
  60: [
    '.....#....#.....',
    '......#..#......',
    '..###......###..',
    '.####......####.',
    '#####......#####',
    '##.##......##.##',
    '###.########.###',
    '....########....',
    '...##########...',
    '..############..',
    '..############..',
    '...##########...',
    '....########....',
    '..#.########.#..',
    '.##..######..##.',
    '##...######...##',
    '#....######....#',
    '....########....',
    '.....######.....',
    '.....######.....',
    '......####......',
    '....#.####.#....',
  ],
  // Deep Cut: anglerfish — glowing lure, round body, big toothed jaw
  80: [
    '.......Y........',
    '.......G........',
    '........L.......',
    '.........L......',
    '..LLL####L......',
    '.L#########L....',
    'L##e#######L....',
    'L###########L...',
    'DDD####DDD##L...',
    'D.D.D.D.D.D.L...',
    '.L###########...',
    '..L#########L...',
    '...LLL###LLL....',
    '................',
    '................',
    '................',
  ],
  // Krillion: gold nautilus shell with spiral chambers and body opening
  100: [
    '..LGGGGgL.......',
    '.LGgDDDgGL......',
    'LGgDgggDgGL.....',
    'GgDgGLLgDgG.....',
    'GgDgLL.oDgG.....',
    'GgDgoeegDgG.....',
    'GgDgLL.oDgG.....',
    'GgDgGLLgDgG.....',
    'LGgDgggDgGL.....',
    '.LGgDDDgGL......',
    '..LGGGGgL.......',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
}

const ICON_DISPLAY_SCALE: Partial<Record<number, number>> = {
  60: 0.75, // lobster grid is tall; scale down so it matches other icons visually
}

function PixelIcon({ pts, size }: { pts: number; size: number }) {
  const P = Math.round(size * 3)
  // Score 0 (no valid answer): pixelated skull & crossbones, sized to match a 16-wide grid icon.
  if (pts === 0) {
    const px = 16 * P
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/skull.png"
        alt="No match"
        width={px}
        height={px}
        style={{ display: 'block', imageRendering: 'pixelated', flexShrink: 0 }}
      />
    )
  }
  const grid = ICONS[pts] ?? ICONS[10]
  const tierColor = TIER_COLORS[pts] ?? '#4a7c59'
  const palette = ICON_PALETTES[pts]
  const cols = grid[0]?.length ?? 16
  const rows = grid.length
  const scale = ICON_DISPLAY_SCALE[pts] ?? 1
  return (
    <svg
      width={Math.round(cols * P * scale)}
      height={Math.round(rows * P * scale)}
      viewBox={`0 0 ${cols * P} ${rows * P}`}
      style={{ display: 'block', imageRendering: 'pixelated', flexShrink: 0 }}
    >
      {grid.map((row, y) =>
        row.split('').map((cell, x) => {
          if (cell === '.') return null
          const fill = cell === '#' ? tierColor : (palette?.[cell] ?? tierColor)
          return <rect key={`${x}-${y}`} x={x * P} y={y * P} width={P} height={P} fill={fill} />
        })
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
