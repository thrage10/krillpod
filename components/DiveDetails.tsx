'use client'

import { useRef, useState } from 'react'
import FromTheDeep, { type AnswerBankState } from '@/components/FromTheDeep'
import { answersByRound, type Day, type DayPlayer } from '@/lib/day'
import { MISS_COLOR, TIER_COLORS, TIER_LABELS, TIER_POINTS } from '@/lib/types'

// One player's dive, prompt by prompt. Opening a prompt shows everyone's answers.
export default function DiveDetails({ day, player, title, myUserId }: {
  day: Day; player: DayPlayer; title: string; myUserId: string | undefined
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [banks, setBanks] = useState<Record<string, AnswerBankState>>({})
  const requestedRef = useRef(new Set<string>())
  const podAnswers = answersByRound(day)

  // Fetch a prompt's example answers the first time it's opened.
  async function loadBank(promptId: string) {
    if (requestedRef.current.has(promptId)) return
    requestedRef.current.add(promptId)
    const params = new URLSearchParams({ prompt: promptId, ...(myUserId && { user: myUserId }) })
    const data = await fetch(`/api/answers?${params}`).then(res => (res.ok ? res.json() : null)).catch(() => null)
    if (!data) requestedRef.current.delete(promptId) // allow a retry
    setBanks(prev => ({ ...prev, [promptId]: data ? { status: 'ready', ...data } : { status: 'error' } }))
  }

  return (
    <div className="mb-8">
      <p className="kp-drift uppercase tracking-widest text-base mb-3">{title}</p>
      {day.prompts.map((prompt, i) => {
          const answer = player.rounds[i]
          // Opens once its answers are in, so it unfolds in one go.
          const expanded = open[prompt.id] && !!banks[prompt.id]
          const tierPts = TIER_POINTS[answer?.score ?? 0] ?? 0
          const tierLabel = TIER_LABELS[answer?.score ?? 0] ?? ''
          const tierColor = TIER_COLORS[tierPts] ?? '#7d93b8'

          return (
            <div key={prompt.id} style={{ background: '#101d33', boxShadow: '0 0 0 1px #1b3050', marginBottom: '8px' }}>
              <button
                onClick={() => {
                  if (!open[prompt.id]) loadBank(prompt.id)
                  setOpen(prev => ({ ...prev, [prompt.id]: !prev[prompt.id] }))
                }}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  padding: '10px 14px', background: 'none', border: 'none', cursor: 'pointer',
                  fontFamily: 'var(--font-vt323), monospace',
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px', flex: 1, minWidth: 0, paddingRight: '8px', textAlign: 'left' }}>
                  <span style={{ fontSize: '13px', color: '#7d93b8', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                    PROMPT {i + 1}
                  </span>
                  <span style={{ fontSize: '17px', color: '#e8f1ff', letterSpacing: '0.03em', textTransform: 'uppercase', lineHeight: 1.2, overflowWrap: 'anywhere' }}>
                    {prompt.text}
                  </span>
                  {answer?.answer && (
                    <span style={{ fontSize: '14px', color: '#4de3ff', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                      → {answer.answer}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '1px', flexShrink: 0 }}>
                  {answer?.score ? (
                    <>
                      <span style={{ fontSize: '22px', color: tierColor, textShadow: `0 0 10px ${tierColor}80`, letterSpacing: '0.04em' }}>
                        +{tierPts}
                      </span>
                      <span style={{ fontSize: '12px', color: `${tierColor}cc`, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                        {tierLabel}
                      </span>
                    </>
                  ) : (
                    <>
                      <span style={{ fontSize: '22px', color: MISS_COLOR, letterSpacing: '0.04em' }}>
                        +0
                      </span>
                      <span style={{ fontSize: '12px', color: MISS_COLOR, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                        No Answer
                      </span>
                    </>
                  )}
                  <span style={{ fontSize: '14px', color: expanded ? '#4de3ff' : '#7d93b8', marginTop: '4px' }}>
                    {expanded ? '▲' : open[prompt.id] ? '...' : '▼'}
                  </span>
                </div>
              </button>

              {expanded && (
                <div style={{ borderTop: '1px solid #1b3050', padding: '12px 14px' }}>
                  <FromTheDeep
                    promptId={prompt.id}
                    bank={banks[prompt.id]}
                    onRetry={() => loadBank(prompt.id)}
                    podAnswers={podAnswers[i + 1]}
                    myUserId={myUserId}
                  />
                </div>
              )}
            </div>
          )
      })}
    </div>
  )
}
