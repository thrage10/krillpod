import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { fetchToday } from '@/lib/krillion/fetch'
import { snapshotCurve } from '@/lib/krillion/snapshot-curve'
import { getGameDate } from '@/lib/game-date'

// Runs daily at 05:10 UTC, just after Krillion's 05:00 UTC reset.
// Writes the day's prompt texts from /api/today, which is available immediately at reset.
// The game is fully playable with prompts alone: submissions are scored live via
// Krillion's /api/submit at play time. The answer bank for the post-game
// recap (a few examples per tier) is filled in later by /api/cron/update-popularity
// (Krillion's /api/answer-popularity returns 403 until popularity accrues through the day).
export async function GET(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const today = getGameDate()
  const errors: string[] = []
  const upserted: string[] = []

  try {
    const todayData = await fetchToday()
    for (const p of todayData.prompts) {
      // Only prompt-identifying columns here — omitting `answers` so a later
      // update-popularity run (or an existing bank) is never wiped by this write.
      const { error } = await supabase
        .from('prompts')
        .upsert(
          {
            id: `${today}:${p.id}`,
            prompt_date: today,
            krillion_prompt_id: p.id,
            prompt_text: p.text,
          },
          { onConflict: 'id' }
        )
      if (error) errors.push(`upsert ${p.id}: ${error.message}`)
      else upserted.push(p.id)
    }
  } catch (e) {
    errors.push(`today: ${e}`)
  }

  // Best-effort: also snapshot the day's score curve. Never let this fail the run.
  let curve = null
  try {
    curve = await snapshotCurve(supabase)
  } catch (e) {
    errors.push(`curve: ${e}`)
  }

  return NextResponse.json({ date: today, upserted, errors, curve })
}

function authorized(req: Request): boolean {
  const auth = req.headers.get('authorization')
  const secrets = [process.env.CRON_SECRET, process.env.KRILLION_FETCH_SECRET].filter(Boolean)
  const bearerOk = secrets.some((s) => auth === `Bearer ${s}`)
  const isVercelCron = req.headers.get('x-vercel-cron') === '1'
  return bearerOk || isVercelCron
}
