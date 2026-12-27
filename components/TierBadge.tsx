import { TIER_COLORS, TIER_LABELS, TIER_POINTS } from '@/lib/types'

// Krillion's own tier sprites, cropped to a tight square. Score 0 (no valid answer)
// has no Krillion sprite, so it gets our skull & crossbones.
const SPRITES: Record<number, { src: string; alt: string }> = {
  0: { src: '/sprites/skull.png', alt: 'No match' },
  10: { src: '/sprites/plankton.png', alt: 'Plankton' },
  15: { src: '/sprites/tooclever.png', alt: 'Too Clever' },
  30: { src: '/sprites/schooler.png', alt: 'Schooler' },
  60: { src: '/sprites/rare.png', alt: 'Rare' },
  85: { src: '/sprites/deepcut.png', alt: 'Deep Cut' },
  100: { src: '/sprites/krillion.png', alt: 'One in a Krillion' },
}

function TierSprite({ pts, size }: { pts: number; size: number }) {
  const px = Math.round(48 * size)
  const { src, alt } = SPRITES[pts] ?? SPRITES[10]
  const color = TIER_COLORS[pts]
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={px}
      height={px}
      style={{
        display: 'block',
        flexShrink: 0,
        // Small sizes shrink the art, where nearest-neighbour drops thin lines.
        imageRendering: px >= 96 ? 'pixelated' : 'auto',
        // Tier glow, so the dark anglerfish stands out from the dark water.
        filter: color ? `drop-shadow(0 0 ${Math.max(2, px / 8)}px ${color}b0)` : undefined,
      }}
    />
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

  if (iconOnly) return <TierSprite pts={pts} size={size} />

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: `${Math.round(size * 6)}px`,
      }}
    >
      {showIcon && <TierSprite pts={pts} size={size} />}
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
