// POST /api/room/submit — score a player's answer by calling Krillion's live
// scoring API, then record the submission. This live call (not the stored answer
// bank) is what actually scores each answer during a game.
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getPostHogServer } from '@/lib/posthog-server'
import { logToPostHog } from '@/lib/posthog-logger'
import { getGameDate } from '@/lib/game-date'

const KRILLION_SUBMIT = 'https://krillion.io/api/submit'

// Awarded points per tier. Deep Cut is 85 (Krillion's raw score for it is ~80);
// snapping to these values maps that raw ~80 straight to 85.
const TIER_SCORES = [10, 30, 60, 85, 100]
function snapTierScore(raw: number): number {
  return TIER_SCORES.reduce((a, b) => Math.abs(b - raw) < Math.abs(a - raw) ? b : a)
}

async function krillionSubmit(
  date: string,
  promptId: string,
  answer: string,
  playerId: string,
  runId: string,
  previewCorrection = true,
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
  const { roomId, userId, answer, timeMsElapsed, round: clientRound, final } = await req.json()
  if (!roomId || !userId) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }
  // An empty answer is only valid on a `final` (timed-out) submission, which
  // records a no-answer row so the round still counts.
  const answerText = typeof answer === 'string' ? answer.trim() : ''
  const hasAnswer = answerText.length > 0
  if (!hasAnswer && !final) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  const supabase = await createClient()

  const { data: room } = await supabase
    .from('rooms')
    .select('status, current_round, prompt_ids, mode')
    .eq('id', roomId)
    .single()

  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 })
  // Allow submissions when active, or when async and revealed (late-joining players)
  if (room.status !== 'active' && !(room.mode === 'async' && room.status === 'revealed')) {
    return NextResponse.json({ error: 'room not active' }, { status: 400 })
  }

  const round: number = room.mode === 'async' && clientRound
    ? Math.max(1, Math.min(Number(clientRound), (room.prompt_ids ?? []).length))
    : (room.current_round ?? 1)
  const promptIds: string[] = room.prompt_ids ?? []
  const currentPromptId = promptIds[round - 1]

  if (!currentPromptId) return NextResponse.json({ error: 'no prompt for this round' }, { status: 400 })

  const { data: prompt } = await supabase
    .from('prompts')
    .select('krillion_prompt_id, prompt_date')
    .eq('id', currentPromptId)
    .single()

  if (!prompt) return NextResponse.json({ error: 'prompt not found' }, { status: 404 })

  // The dive's game day has rolled over (05:00 UTC) — this dive has expired.
  // Don't record anything; the client shows the "yesterday's Krillion expired" screen.
  if (prompt.prompt_date !== getGameDate()) {
    return NextResponse.json({ matched: false, expired: true })
  }

  // Scope playerId to room+user so each room session is independent in Krillion's tracking.
  // Using just userId caused cross-room collisions: playing in group A blocked group B for the same user.
  const playerId = `${roomId.slice(0, 18)}-${userId.slice(0, 17)}`
  const runId = `${roomId.slice(0, 8)}-${userId.slice(0, 8)}`

  // Score the answer with Krillion only if the player actually typed one.
  let krillion: { accepted: boolean; tier?: string; score?: number; answer?: string; correction?: string } | null = null
  if (hasAnswer) {
    try {
      krillion = await krillionSubmit(prompt.prompt_date, prompt.krillion_prompt_id, answerText, playerId, runId)
    } catch {
      logToPostHog('warn', 'krillion scoring unavailable', { room_id: roomId, round, posthogDistinctId: userId })
      return NextResponse.json({ error: 'scoring unavailable' }, { status: 503 })
    }

    // Fuzzy correction — tell client to show confirmation, don't store yet.
    // Skipped on a final (timed-out) submission, which records a no-answer row below.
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

  const { error } = await supabase
    .from('submissions')
    .upsert({
      room_id: roomId,
      user_id: userId,
      round,
      raw_answer: answerText, // '' on a no-answer timeout (column is NOT NULL)
      matched_answer: matchedAnswer,
      score: pointScore,
      time_ms: timeMsElapsed ?? null,
    }, { onConflict: 'room_id,user_id,round' })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Check if all members have submitted for this round
  const { data: members } = await supabase
    .from('room_members')
    .select('user_id')
    .eq('room_id', roomId)

  const { data: roundSubs } = await supabase
    .from('submissions')
    .select('user_id')
    .eq('room_id', roomId)
    .eq('round', round)

  const allDone = (members?.length ?? 0) > 0 &&
    (roundSubs?.length ?? 0) >= (members?.length ?? 0)

  const isLastRound = round >= promptIds.length

  if (allDone) {
    if (isLastRound) {
      await supabase
        .from('rooms')
        .update({ status: 'revealed', revealed_at: new Date().toISOString() })
        .eq('id', roomId)
    } else {
      await supabase
        .from('rooms')
        .update({ current_round: round + 1, round_started_at: new Date().toISOString() })
        .eq('id', roomId)
    }
  }

  const posthog = getPostHogServer()
  if (posthog) {
    posthog.capture({
      distinctId: userId,
      event: 'answer_submitted',
      properties: {
        room_id: roomId,
        round,
        score: pointScore,
        matched: isMatch,
        time_ms: timeMsElapsed ?? null,
        mode: room.mode,
      },
    })
    if (isLastRound) {
      posthog.capture({
        distinctId: userId,
        event: 'dive_completed',
        properties: { room_id: roomId, round_count: promptIds.length, mode: room.mode },
      })
    }
    await posthog.flush().catch(() => {})
  }

  if (isLastRound) {
    logToPostHog('info', 'dive completed', { room_id: roomId, round_count: promptIds.length, posthogDistinctId: userId })
  }

  return NextResponse.json({
    matched: isMatch,
    matchedAnswer,
    score: pointScore,
    exact: isMatch ? true : null,
    round,
    allDone,
    isLastRound,
    recorded: !isMatch,
  })
}
