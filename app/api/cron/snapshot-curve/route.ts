import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { fetchToday } from '@/lib/krillion/fetch'
import { getGameDate } from '@/lib/game-date'

// Runs near the end of the game day (04:50 UTC, before Krillion's 05:00 UTC reset)
// to snapshot the day's near-final score distribution. Krillion's complete endpoint
// only answers for the current day, so this is the one chance to capture it. Past
// games read this back to draw the bell curve; a pod's points are placed from their
// final dives at view time, so only the distribution itself is stored here.
export async function GET(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const date = getGameDate()
  try {
    const today = await fetchToday()
    if (today.date !== date) throw new Error(`krillion is on ${today.date}, expected ${date}`)

    const res = await fetch('https://krillion.io/api/today/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // score/record irrelevant — we only want the population distribution, and
      // record: false keeps this from counting as a play.
      body: JSON.stringify({ date, revision: today.revision, playerId: randomUUID(), score: 0, record: false }),
    })
    if (!res.ok) throw new Error(`krillion complete ${res.status}`)
    const { dist } = await res.json()
    if (!Array.isArray(dist) || !dist.some((n: number) => n > 0)) {
      throw new Error('no distribution in response')
    }

    const { error } = await supabase
      .from('score_curves')
      .upsert({ prompt_date: date, dist, updated_at: new Date().toISOString() }, { onConflict: 'prompt_date' })
    if (error) throw error

    return NextResponse.json({ date, buckets: dist.length })
  } catch (e) {
    return NextResponse.json({ date, error: String(e) }, { status: 500 })
  }
}

function authorized(req: Request): boolean {
  const auth = req.headers.get('authorization')
  const secrets = [process.env.CRON_SECRET, process.env.KRILLION_FETCH_SECRET].filter(Boolean)
  const bearerOk = secrets.some((s) => auth === `Bearer ${s}`)
  const isVercelCron = req.headers.get('x-vercel-cron') === '1'
  return bearerOk || isVercelCron
}
