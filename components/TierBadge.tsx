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
  // Plankton — teal flagella, cyan body rim, green body, bright-green spots, orange eye
  10: {
    T: '#2ab0b0',
    C: '#9ff0f0',
    e: '#0d1a2e',
    g: '#1e8040',
    G: '#7ec830',
    Y: '#d8ff40',
    o: '#ff9900',
  },
  // Schooler — fish eye (body uses the tier color)
  30: {
    e: '#0a2838',
  },
  // Rare — lobster: dark-red accents, orange claw interior (body uses the tier color)
  60: {
    D: '#7a0000',
    o: '#ff8800',
  },
  // Deep Cut — anglerfish: dark-purple teeth, lavender highlights, dark eye, yellow lure, teal glow
  80: {
    D: '#3a1060',
    L: '#e0bbff',
    e: '#0d0d20',
    Y: '#ffee33',
    G: '#66ffcc',
  },
  // Krillion — gold nautilus: gold tones, dark chamber dividers, flesh body opening, dark eye
  100: {
    G: '#ffd700',
    g: '#9a6b00',
    L: '#fff6b0',
    D: '#3a2600',
    o: '#ffb060',
    e: '#0d0d0d',
  },
}

// 32×32 pixel grids (scale 0.5 → same display box as the 16-wide skull)
const ICONS: Record<number, string[]> = {
  // Plankton — one-eyed green cell: cyan-rimmed body, bright-green mottling, single orange eye, radiating teal flagella
  10: [
    '................................',
    '................................',
    '................................',
    '................................',
    '............................T...',
    '...............C...........T....',
    '...........CCCCCCCCC.....TT.....',
    '.........CCCCCgggCCCCC..T.......',
    '........CCCgggggggggCCCT........',
    '.......CCYYYGggggggggCCC........',
    '.......CCYYYGGggggggggCC....TT..',
    '......CCgYYYGGgCCCgGgggCCTTT....',
    '......CCgGGGGGCoooCGGggCC.......',
    '......CCggGGGCoooooCGGgCC.......',
    '......CggggggCooeeoCGgggC.......',
    '.....CCggggggCooeeoCggggCC......',
    '......CgggggggCoooCgggggC.......',
    '......CCgggggGgCCCgggggCC.......',
    '......CCggggGGGggggGGGgCC.......',
    '......CCgggGGGGGgggGGGgCC.......',
    '.......CCgggGGGggggGGGCC........',
    '.......CCCgggGgggggggCCC........',
    '........CCCgggggggggCCC.........',
    '.......T.CCCCCgggCCCCC.TT.......',
    '.......T...CCCCCCCCC.....T......',
    '......T....T...C..........T.....',
    '.....T.....T...............T....',
    '....T......T....................',
    '..........T.....................',
    '..........T.....................',
    '................................',
    '................................',
  ],
  // Schooler — three neon-blue fish in a staggered school, each facing right with a forked tail and eye
  30: [
    '................................',
    '................................',
    '.......................#........',
    '........#...........###.........',
    '........###......#######........',
    '........#.##...###########......',
    '........#..##.#############.....',
    '........#...############e###....',
    '........#...################....',
    '........#...################....',
    '........#..##.#############.....',
    '........#.##.#.###########......',
    '........#####....#######........',
    '.......#######..................',
    '##...###########................',
    '.##.#############...............',
    '..############e###..............',
    '..################..............',
    '..################..............',
    '.##.#############.......#.......',
    '##...###########.....###........',
    '.......#######....#######.......',
    '.........####...###########.....',
    '.........#..##.#############....',
    '.........#...############e###...',
    '.........#....###############...',
    '.........#...################...',
    '.........#..##.#############....',
    '.........####...###########.....',
    '.........##.......#######.......',
    '.........#......................',
    '................................',
  ],
  // Rare — red lobster (top-down): antennae, two pincer claws with orange interior, segmented carapace + tail fan, legs
  60: [
    '................................',
    '............DD....DD............',
    '............DD....DD............',
    '............D......D............',
    '............D......D............',
    '...........DD......DD...........',
    '...........DD......DD...........',
    '.....###...DD......DD...###.....',
    '..#D######D.D.####.D.D######D#..',
    '..DDD#####D.########.D#####DDD..',
    '..#D#######.########.#######D#..',
    '...#ooo###.##########.###ooo#...',
    '..######o#.##########.#o######..',
    '....ooooo.############.ooooo....',
    '......o...############...o......',
    '...####...############...####...',
    '......####################......',
    '..........############..........',
    '...####....##########....####...',
    '.......##################.......',
    '............########............',
    '...####....DDDDDDDDDD....####...',
    '......#####.########.#####......',
    '.............######.............',
    '............DDDDDDDD............',
    '.............######.............',
    '.............######.............',
    '............#DDDDDD#............',
    '.............######.............',
    '............########............',
    '...........##########...........',
    '............########............',
  ],
  // Deep Cut — purple anglerfish: glowing lure on a stalk, round body, big eye, toothy grin, fins
  80: [
    '...........G....................',
    '..........GYG...................',
    '.........GYYYG..................',
    '..........GYG...................',
    '...........GL...................',
    '.............L..................',
    '.............L..................',
    '..............L............L....',
    '..............L...........L.....',
    '..............L.#........L......',
    '...........###########..L.......',
    '..........#L##LLLLL####.........',
    '........#LLLLL######LL###.......',
    '.......##LeeeL########L###......',
    '.......#LLeeeLL########L##......',
    '......##LLeeeL##########L##.....',
    '......#L#LLLLL###########L#.....',
    '......#L###L#############L#.....',
    '.....##L#################L##....',
    '......L###################L.....',
    '......#L#################L#.....',
    '......#L#################L#.....',
    '....DDLDDLDDLDDLDDLDDLDD#L......',
    '.....DLLDLLDLLDLLDLLDLD#L#......',
    '.....DDLDDLDDLDDLDDLDDDL#.......',
    '..........L###########L.........',
    '...........LL#######LL...L......',
    '..............LLLLL.......L.....',
    '..........................LL....',
    '............................L...',
    '................................',
    '................................',
  ],
  // Krillion — gold nautilus: spiral shell with dark chamber dividers, light-gold highlights, body opening + tentacles
  100: [
    '................................',
    '................................',
    '................................',
    '.................g..............',
    '............gggggGggggg.........',
    '..........gggGGGGGGGGGggg.......',
    '.........ggGGGGGGGGGGGGGgg......',
    '........gGGGGGGGGLGGGGGGGGg.....',
    '.......gGGGGDLDDDDGGGLGGGGGg....',
    '......gGGGDDDGGGGGDDGGGGGGGGg...',
    '......gGGDLGGGGGGGGDDGGGLGGGg...',
    '.....gGGDDGGGGGLLGLLDDGGGGGGGg..',
    '.....gGGDLGGGGLGGGGGLDGGGLGGGg..',
    '.....gGDGGGGGLGGGGGGGLGGGGGGGgoo',
    '.....gGDGGGGGGGGDDDGGDGGGGooooo.',
    '....gGDGLGGGLGGDDGDGGDLGGooooog.',
    '.....gDGGGGGGGGDDGGGDDGGoooeooo.',
    '.....gDGGGGGGLGGDDGDDLGGoooooooo',
    '.....gDGGLGGGGLGGDDDLGGooooooooo',
    '.....gDGGGGGGGGLLGLLGGGGooooooo.',
    '......DGGGLGGGGGGGGGGGGGooooooo.',
    '......DGGGGGGGGGGGGGGGGGGooooooo',
    '......DgGGGGGLGGGGGGGLGGGGooo...',
    '........gGGGGGGGGLGGGGGGGGg.o...',
    '.........ggGGGGGGGGGGGGGgg...oo.',
    '..........gggGGGGGGGGGggg......o',
    '............gggggGggggg.........',
    '.................g..............',
    '................................',
    '................................',
    '................................',
    '................................',
  ],
}

const ICON_DISPLAY_SCALE: Partial<Record<number, number>> = {
  // Every creature grid is 32 wide; 0.5 renders it in the same 16-wide box as the skull.
  10: 0.5,
  30: 0.5,
  60: 0.5,
  80: 0.5,
  100: 0.5,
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
