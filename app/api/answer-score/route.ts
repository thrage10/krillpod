// POST /api/answer-score — look up the EXACT Krillion score for one answer, on
// demand. Used by the dive-complete recap's "click an answer to see its score".
//
// Scores via Krillion's live /api/submit (the authoritative scorer; a score is a
// fixed property of the answer for the day and does not change). This is read-only:
// it does NOT record a submission in our DB. Popularity is never involved here.
import { NextResponse } from 'next/server'

const KRILLION_SUBMIT = 'https://krillion.io/api/submit'

// Awarded points per tier. Deep Cut is 85 (Krillion's raw score for it is ~80).
const TIER_SCORES = [10, 30, 60, 85, 100]
function snapTierScore(raw: number): number {
  return TIER_SCORES.reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a))
}

export async function POST(req: Request) {
  const { date, promptId, answer } = await req.json()
  const answerText = typeof answer === 'string' ? answer.trim() : ''
  if (!date || !promptId || !answerText) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  // Arbitrary per-request ids, same shape the game's submit uses. Not tied to a user
  // so this score check can't be mistaken for a real dive submission.
  const rand = () => Math.random().toString(36).slice(2, 12)
  const playerId = `score-${rand()}`
  const runId = `score-${rand().slice(0, 8)}`

  try {
    const res = await fetch(KRILLION_SUBMIT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, promptId, answer: answerText, previewCorrection: true, playerId, runId }),
      next: { revalidate: 0 },
    })
    if (!res.ok) return NextResponse.json({ error: 'scoring unavailable' }, { status: 503 })
    const k: { accepted?: boolean; tier?: string; score?: number; answer?: string } = await res.json()
    const matched = !!(k.accepted && k.tier)
    const score = matched && k.score != null ? snapTierScore(k.score) : null
    return NextResponse.json({ matched, score, tier: k.tier ?? null, matchedAnswer: k.answer ?? null })
  } catch {
    return NextResponse.json({ error: 'scoring unavailable' }, { status: 503 })
  }
}
