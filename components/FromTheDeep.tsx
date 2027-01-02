import AnswerSearch from '@/components/AnswerSearch'
import type { PodAnswer } from '@/lib/awards'
import { TIER_LABELS, TIER_POINTS, type Answer } from '@/lib/types'

export type AnswerBankState = { status: 'error' } | { status: 'ready'; answers: Answer[]; total: number }

const TIER_ORDER = [10, 15, 30, 60, 85, 100] as const

// Answers shown per tier: the pod's first, then examples to fill up.
const ANSWERS_PER_TIER = 8

const noteStyle = { color: '#7d93b8', fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.06em' } as const

// Chip color says whose answer it is, never the tier (red for Rare read as an error).
const CHIP_COLORS = {
  mine: { background: '#4de3ff26', boxShadow: '0 0 0 1px #4de3ff', color: '#4de3ff' },
  pod: { background: '#e8f1ff1f', boxShadow: '0 0 0 1px #e8f1ffa0', color: '#e8f1ff' },
  other: { boxShadow: '0 0 0 1px #1b3050', color: '#7d93b8' },
}

// One prompt's answers by tier, shallow to deep: what the pod said (named under the
// chip) plus example answers. Pod scores are the ones Krillion gave at
// play time. Below them, a search of every answer, on days that have the full list.
export default function FromTheDeep({ promptId, bank, onRetry, podAnswers, myUserId }: {
  promptId: string; bank: AnswerBankState; onRetry: () => void; podAnswers: PodAnswer[]; myUserId: string | undefined
}) {
  const examples = bank.status === 'ready' ? bank.answers : []
  const said = new Set(podAnswers.map(a => a.answer?.toLowerCase()))
  const misses = podAnswers.filter(a => !a.score)

  const tiers = TIER_ORDER.map(tier => {
    // Podmates who gave the same answer share a chip.
    const pod = new Map<string, { name: string; players: PodAnswer[] }>()
    for (const a of podAnswers) {
      if (!a.answer || TIER_POINTS[a.score ?? 0] !== tier) continue
      const key = a.answer.toLowerCase()
      if (!pod.has(key)) pod.set(key, { name: a.answer, players: [] })
      pod.get(key)!.players.push(a)
    }
    const inTier = examples.filter(a => a.score === tier)
    return {
      tier,
      pod: [...pod.values()],
      others: inTier.filter(a => !said.has(a.name.toLowerCase())).slice(0, Math.max(0, ANSWERS_PER_TIER - pod.size)),
      quip: tier === 100 && inTier.length === 1 ? inTier[0].quip : undefined,
    }
  }).filter(t => t.pod.length + t.others.length > 0)

  const chip = { display: 'inline-block', padding: '3px 8px', fontSize: '16px', lineHeight: 1.2, overflowWrap: 'anywhere' } as const

  return (
    <div>
      <p style={{ ...noteStyle, marginBottom: '6px' }}>FROM THE DEEP</p>
      {tiers.map(({ tier, pod, others, quip }) => {
        return (
          <div
            key={tier}
            style={{
              display: 'flex', gap: '12px', padding: '10px', marginBottom: '4px',
              background: '#0b1526',
              fontFamily: 'var(--font-vt323), monospace', letterSpacing: '0.04em', textTransform: 'uppercase',
            }}
          >
            <div style={{ width: '72px', flexShrink: 0, color: '#7d93b8', lineHeight: 1.1 }}>
              <div style={{ fontSize: '18px' }}>+{tier}</div>
              <div style={{ fontSize: '13px' }}>{TIER_LABELS[tier]}</div>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: '8px 6px' }}>
                {pod.map(({ name, players }) => {
                  const mine = players.some(p => p.userId === myUserId)
                  return (
                  <div key={name} style={{ maxWidth: '100%', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
                    <span style={{ ...chip, ...(mine ? CHIP_COLORS.mine : CHIP_COLORS.pod) }}>{name}</span>
                    <div style={{ fontSize: '13px', lineHeight: 1.2, marginTop: '3px', overflowWrap: 'anywhere' }}>
                      {players.map((p, i) => (
                        <span key={p.userId} style={{ color: p.userId === myUserId ? '#4de3ff' : '#e8f1ff' }}>{i > 0 && ', '}{p.nickname}</span>
                      ))}
                    </div>
                  </div>
                  )
                })}
                {others.map(a => (
                  <span key={a.name} style={{ ...chip, ...CHIP_COLORS.other }}>{a.name}</span>
                ))}
              </div>
              {quip && <div style={{ fontSize: '14px', lineHeight: 1.2, color: '#7d93b8', textTransform: 'none', marginTop: '6px' }}>{quip}</div>}
            </div>
          </div>
        )
      })}
      {misses.length > 0 && (
        <p style={{ ...noteStyle, fontSize: '14px', marginTop: '8px', overflowWrap: 'anywhere' }}>
          NO SCORE: {misses.map(a => a.answer ? `${a.nickname} (${a.answer})` : a.nickname).join(', ')}
        </p>
      )}
      {bank.status === 'ready' && bank.total > 0 && (
        <AnswerSearch promptId={promptId} total={bank.total} myUserId={myUserId} />
      )}
      {bank.status === 'error' && (
        <button className="kp-btn-cyan" onClick={onRetry} style={{ marginTop: '12px' }}>COULDN&apos;T LOAD ANSWERS — RETRY</button>
      )}
    </div>
  )
}
