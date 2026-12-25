// POST /api/dive/expire — a player's in-progress dive is force-expired because the
// game day rolled over (05:00 UTC) while they were mid-dive. Delete that day's
// answers so the abandoned dive leaves no score logged. Finished dives are kept.
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getGameDate } from '@/lib/game-date'

export async function POST(req: Request) {
  const { userId, date } = await req.json()
  if (!userId || !date) {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }
  if (date >= getGameDate()) {
    return NextResponse.json({ error: 'dive has not expired' }, { status: 400 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const [{ count: prompts }, { count: answered }] = await Promise.all([
    supabase.from('prompts').select('id', { count: 'exact', head: true }).eq('prompt_date', date),
    supabase.from('submissions').select('id', { count: 'exact', head: true }).eq('prompt_date', date).eq('user_id', userId),
  ])
  if (prompts === null || answered === null) {
    return NextResponse.json({ error: 'lookup failed' }, { status: 500 })
  }
  if (answered >= prompts) return NextResponse.json({ ok: true })

  const { error } = await supabase
    .from('submissions')
    .delete()
    .eq('prompt_date', date)
    .eq('user_id', userId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
