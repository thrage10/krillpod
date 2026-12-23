// POST /api/room/expire — a player's in-progress dive is force-expired because the
// game day rolled over (05:00 UTC) while they were mid-dive. Delete that player's
// submissions for the room so the abandoned dive leaves no score logged.
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export async function POST(req: Request) {
  const { roomId, userId } = await req.json()
  if (!roomId || !userId) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const { error } = await supabase
    .from('submissions')
    .delete()
    .eq('room_id', roomId)
    .eq('user_id', userId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
