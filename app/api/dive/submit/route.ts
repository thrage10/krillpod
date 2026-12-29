// POST /api/dive/submit — score a player's answer by calling Krillion's live
// scoring API, then record the submission. This live call (not the stored answer
// bank) is what actually scores each answer during a game.
import { after, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getPostHogServer } from '@/lib/posthog-server'
import { logToPostHog } from '@/lib/posthog-logger'
import { getGameDate } from '@/lib/game-date'
import { notifyPod } from '@/lib/push'
import { KRILLION_URL } from '@/lib/krillion/site'

const KRILLION_SUBMIT = `${KRILLION_URL}/api/submit`

// Awarded points per tier. Deep Cut is 85 (Krillion's raw score for it is ~80);
// snapping to these values maps that raw ~80 straight to 85.
const TIER_SCORES = [10, 15, 30, 60, 85, 100]
function snapTierScore(raw: number): number {
  return TIER_SCORES.reduce((a, b) => Math.abs(b - raw) < Math.abs(a - raw) ? b : a)
}

async function krillionSubmit(
  date: string,
  promptId: string,
  answer: string,
  playerId: string,
  runId: string,
  previewCorrection: boolean, // false when the timer runs out: a close answer is accepted as its correction, without asking
): Promise<{ accepted: boolean; tier?: string; score?: number; answer?: string; correction?: string }> {
  const res = await fetch(KRILLION_SUBMIT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ date, promptId, answer, previewCorrection, playerId, runId }),
    next: { revalidate: 0 },
  })
  if (!res.ok) throw new Error(`krillion submit ${res.status}`)
  return res.json()
}

export async function POST(req: Request) {
  const { userId, date, round, answer, timeMsElapsed, final } = await req.json()
  if (!userId || !date || !Number.isInteger(round) || round < 1) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }
  // An empty answer is only valid on a `final` (timed-out) submission, which
  // records a no-answer row so the round still counts.
  const answerText = typeof answer === 'string' ? answer.trim() : ''
  const hasAnswer = answerText.length > 0
  if (!hasAnswer && !final) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  // The dive's game day has rolled over (05:00 UTC) — this dive has expired.
  // Don't record anything; the client shows the "yesterday's Krillion expired" screen.
  if (date !== getGameDate()) {
    return NextResponse.json({ matched: false, expired: true })
  }

  const supabase = await createClient()

  // Round N is the day's Nth prompt.
  const { data: prompts } = await supabase
    .from('prompts')
    .select('krillion_prompt_id')
    .eq('prompt_date', date)
    .order('krillion_prompt_id')

  const promptId = prompts?.[round - 1]?.krillion_prompt_id
  if (!promptId) return NextResponse.json({ error: 'no prompt for this round' }, { status: 404 })

  // One dive per player per day.
  const playerId = userId
  const runId = `${userId.slice(0, 8)}-${date}`

  // Score the answer with Krillion only if the player actually typed one.
  let krillion: { accepted: boolean; tier?: string; score?: number; answer?: string; correction?: string } | null = null
  if (hasAnswer) {
    try {
      krillion = await krillionSubmit(date, promptId, answerText, playerId, runId, !final)
    } catch {
      logToPostHog('warn', 'krillion scoring unavailable', { prompt_date: date, round, posthogDistinctId: userId })
      return NextResponse.json({ error: 'scoring unavailable' }, { status: 503 })
    }

    // Fuzzy correction — tell client to show confirmation, don't store yet.
    // Never happens on a final (timed-out) submission: Krillion takes the correction itself.
    if (!krillion.accepted && krillion.correction && !final) {
      return NextResponse.json({ matched: false, correction: krillion.correction })
    }
  }

  const isMatch = !!(krillion && krillion.accepted && krillion.tier)

  // A non-final miss (a wrong guess with time still on the clock) isn't stored —
  // let the player keep retrying this round.
  if (!isMatch && !final) {
    return NextResponse.json({ matched: false })
  }

  // Store the result: a real match, or — on a timeout (final) — a no-answer row
  // (score null) so every round the player reached is recorded. This keeps the
  // "played / completed / next round" counts correct even when a round (including
  // the last) is timed out. A later correct answer upserts over any earlier row.
  const pointScore = isMatch && krillion!.score != null ? snapTierScore(krillion!.score) : null
  const matchedAnswer = isMatch ? (krillion!.answer ?? answerText) : null

  // Saving the last round finishes the dive, unless it was already saved before.
  const isLastRound = round >= prompts!.length
  const { count: savedBefore } = isLastRound
    ? await supabase
        .from('submissions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('prompt_date', date)
        .eq('round', round)
    : { count: null }

  const { error } = await supabase
    .from('submissions')
    .upsert({
      user_id: userId,
      prompt_date: date,
      round,
      raw_answer: answerText, // '' on a no-answer timeout (column is NOT NULL)
      matched_answer: matchedAnswer,
      score: pointScore,
      time_ms: timeMsElapsed ?? null,
    }, { onConflict: 'user_id,prompt_date,round' })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Sent after the response, so the player never waits on it.
  if (isLastRound && !savedBefore) after(() => notifyPod(userId, date, prompts!.length))

  const posthog = getPostHogServer()
  if (posthog) {
    posthog.capture({
      distinctId: userId,
      event: 'answer_submitted',
      properties: {
        prompt_date: date,
        round,
        score: pointScore,
        matched: isMatch,
        time_ms: timeMsElapsed ?? null,
      },
    })
    if (isLastRound) {
      posthog.capture({
        distinctId: userId,
        event: 'dive_completed',
        properties: { prompt_date: date, round_count: prompts!.length },
      })
    }
    await posthog.flush().catch(() => {})
  }

  if (isLastRound) {
    logToPostHog('info', 'dive completed', { prompt_date: date, round_count: prompts!.length, posthogDistinctId: userId })
  }

  return NextResponse.json({
    matched: isMatch,
    matchedAnswer,
    score: pointScore,
    exact: isMatch ? true : null,
    round,
    isLastRound,
    recorded: !isMatch,
  })
}
