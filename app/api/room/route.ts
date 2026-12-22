import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getGameDate } from '@/lib/game-date'
import { getPostHogServer } from '@/lib/posthog-server'
import { logToPostHog } from '@/lib/posthog-logger'

// POST /api/room — start today's game room for a group. Idempotent: if a room
// already exists for this group + today's date, it returns that one instead of
// creating a duplicate.
export async function POST(req: Request) {
  const { groupId, mode, hostId } = await req.json()
  if (!groupId || !mode || !hostId) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  const supabase = await createClient()
  const gameDate = getGameDate()

  // One room per group per day: if today's room already exists, return it instead of
  // creating a duplicate (idempotent). Guards against a user starting a dive twice.
  const { data: existingRoom } = await supabase
    .from('rooms')
    .select()
    .eq('group_id', groupId)
    .eq('prompt_date', gameDate)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (existingRoom) {
    await supabase
      .from('room_members')
      .upsert({ room_id: existingRoom.id, user_id: hostId }, { onConflict: 'room_id,user_id', ignoreDuplicates: true })
    return NextResponse.json(existingRoom)
  }

  // Fetch all prompt IDs for today
  const { data: prompts } = await supabase
    .from('prompts')
    .select('id, krillion_prompt_id')
    .eq('prompt_date', gameDate)
    .order('krillion_prompt_id')

  if (!prompts?.length) {
    return NextResponse.json({ error: 'no prompts for today' }, { status: 404 })
  }

  const promptIds = prompts.map((p) => p.id)

  const now = new Date().toISOString()
  const isAsync = mode === 'async'

  const { data: room, error } = await supabase
    .from('rooms')
    .insert({
      group_id: groupId,
      prompt_id: promptIds[0],
      prompt_date: gameDate,
      prompt_ids: promptIds,
      current_round: 1,
      mode,
      host_id: hostId,
      // Async rooms start immediately — no lobby needed
      ...(isAsync ? { status: 'active', started_at: now, round_started_at: now } : {}),
    })
    .select()
    .single()

  if (error) {
    // Concurrent request already created today's room (unique violation on
    // group_id + prompt_date) — return the existing room instead of failing.
    if (error.code === '23505') {
      const { data: raced } = await supabase
        .from('rooms')
        .select()
        .eq('group_id', groupId)
        .eq('prompt_date', gameDate)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      if (raced) {
        await supabase
          .from('room_members')
          .upsert({ room_id: raced.id, user_id: hostId }, { onConflict: 'room_id,user_id', ignoreDuplicates: true })
        return NextResponse.json(raced)
      }
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  await supabase.from('room_members').insert({ room_id: room.id, user_id: hostId })

  const posthog = getPostHogServer()
  if (posthog) {
    posthog.capture({
      distinctId: hostId,
      event: 'room_created',
      properties: { room_id: room.id, group_id: groupId, mode, round_count: promptIds.length },
    })
    await posthog.flush().catch(() => {})
  }

  logToPostHog('info', 'room created', {
    room_id: room.id,
    group_id: groupId,
    mode,
    round_count: promptIds.length,
    posthogDistinctId: hostId,
  })

  return NextResponse.json(room)
}
