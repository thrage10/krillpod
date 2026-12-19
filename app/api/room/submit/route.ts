import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { matchAnswer } from '@/lib/krillion/match'
import { TIER_POINTS } from '@/lib/types'
import type { Answer } from '@/lib/types'

export async function POST(req: Request) {
  const { roomId, userId, answer, timeMsElapsed } = await req.json()
  if (!roomId || !userId || !answer) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  const supabase = await createClient()

  const { data: room } = await supabase
    .from('rooms')
    .select('status, current_round, prompt_ids')
    .eq('id', roomId)
    .single()

  if (!room) return NextResponse.json({ error: 'room not found' }, { status: 404 })
  if (room.status !== 'active') return NextResponse.json({ error: 'room not active' }, { status: 400 })

  const round: number = room.current_round ?? 1
  const promptIds: string[] = room.prompt_ids ?? []
  const currentPromptId = promptIds[round - 1]

  if (!currentPromptId) return NextResponse.json({ error: 'no prompt for this round' }, { status: 400 })

  const { data: prompt } = await supabase
    .from('prompts')
    .select('answers')
    .eq('id', currentPromptId)
    .single()

  const answers: Answer[] = prompt?.answers ?? []
  const result = matchAnswer(answer, answers)
  const pointScore = result.matched ? (TIER_POINTS[result.answer.score] ?? result.answer.score) : null

  const { error } = await supabase
    .from('submissions')
    .upsert({
      room_id: roomId,
      user_id: userId,
      round,
      raw_answer: answer,
      matched_answer: result.matched ? result.answer.name : null,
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
      // Final round done — mark revealed
      await supabase
        .from('rooms')
        .update({ status: 'revealed', revealed_at: new Date().toISOString() })
        .eq('id', roomId)
    } else {
      // Advance to next round — stamp start time so all clients sync their timers
      await supabase
        .from('rooms')
        .update({ current_round: round + 1, round_started_at: new Date().toISOString() })
        .eq('id', roomId)
    }
  }

  return NextResponse.json({
    matched: result.matched,
    matchedAnswer: result.matched ? result.answer.name : null,
    score: pointScore,
    exact: result.matched ? result.exact : null,
    round,
    allDone,
    isLastRound,
  })
}
