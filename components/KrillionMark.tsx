import TierBadge from '@/components/TierBadge'

// A small gold krill, shown forever beside anyone who has ever scored a Krillion
// (+100), and beside a flashback date where someone in the group did. Reuses the
// Krillion tier sprite and its gold glow, so it reads as the same badge everywhere.
export default function KrillionMark({ size = 0.4 }: { size?: number }) {
  return (
    <span
      title="One in a Krillion"
      aria-label="One in a Krillion"
      style={{ display: 'inline-flex', verticalAlign: 'middle', marginLeft: '6px', flexShrink: 0 }}
    >
      <TierBadge score={100} size={size} iconOnly />
    </span>
  )
}
