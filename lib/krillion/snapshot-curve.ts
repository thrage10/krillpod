import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchToday } from '@/lib/krillion/fetch'
import { KRILLION_URL } from '@/lib/krillion/site'
import { getGameDate } from '@/lib/game-date'

// Capture the current game day's Krillion score distribution into score_curves, so
// past games can show the bell curve. Krillion's complete endpoint only answers for
// the live day, so every cron that runs through the day calls this: the row grows as
// more players finish, and the last run before the 05:00 UTC reset holds the
// near-final curve. Idempotent upsert on prompt_date. Only the distribution is kept —
// a pod's points are placed from their final dives at view time.
export async function snapshotCurve(supabase: SupabaseClient): Promise<{ date: string; buckets: number }> {
  const date = getGameDate()
  const today = await fetchToday()
  if (today.date !== date) throw new Error(`krillion is on ${today.date}, expected ${date}`)

  const res = await fetch(`${KRILLION_URL}/api/today/complete`, {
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

  return { date, buckets: dist.length }
}
