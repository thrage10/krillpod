import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getGameDate } from '@/lib/game-date'

export async function POST(req: Request) {
  const { groupId, mode, deadline, hostId } = await req.json()
  if (!groupId || !mode || !hostId) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  const supabase = await createClient()
  const gameDate = getGameDate()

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
      deadline: deadline ?? null,
      host_id: hostId,
      // Async rooms start immediately — no lobby needed
      ...(isAsync ? { status: 'active', started_at: now, round_started_at: now } : {}),
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await supabase.from('room_members').insert({ room_id: room.id, user_id: hostId })

  return NextResponse.json(room)
}
