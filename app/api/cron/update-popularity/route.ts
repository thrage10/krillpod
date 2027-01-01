import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { fetchToday, fetchPopularity } from '@/lib/krillion/fetch'
import { snapshotCurve } from '@/lib/krillion/snapshot-curve'
import { findTierAction, fetchTieredAnswers, pickExamples } from '@/lib/krillion/tiers'
import { saveFullAnswers } from '@/lib/krillion/archive'
import { getGameDate } from '@/lib/game-date'

// Runs a few times through the day (9am/12pm/3pm ET). Krillion publishes
// /api/answer-popularity later in the day — it returns 403 right after the 05:00 UTC
// reset and then accrues votes continuously. Each run refreshes the example answers on
// the post-game recap: Krillion's real tiers, with popularity picking which to show.
// This does NOT affect live scoring, which happens via Krillion's /api/submit at play time.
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
  const updated: string[] = []
  const archived: string[] = []

  // Prompt texts — keep them fresh and ensure a row exists even if fetch-prompts missed.
  const promptTexts: Record<string, string> = {}
  let revision = ''
  try {
    const todayData = await fetchToday()
    revision = todayData.revision
    for (const p of todayData.prompts) promptTexts[p.id] = p.text
  } catch (e) {
    errors.push(`today: ${e}`)
  }

  try {
    const pop = await fetchPopularity(today)
    const actionId = await findTierAction()
    for (const [promptId, counts] of Object.entries(pop.prompts)) {
      // On failure keep whatever is already stored.
      let full
      try {
        full = await fetchTieredAnswers(actionId, today, promptId, revision)
      } catch (e) {
        errors.push(`tiers ${promptId}: ${e}`)
        continue
      }

      // Keep the whole list for local archive scoring before trimming it to recap
      // examples. Best-effort: a storage hiccup must never block the popularity update.
      try {
        await saveFullAnswers(supabase, today, promptId, full)
        archived.push(promptId)
      } catch (e) {
        errors.push(`archive ${promptId}: ${e}`)
      }

      const answers = pickExamples(full, counts)
      const row: Record<string, unknown> = {
        id: `${today}:${promptId}`,
        prompt_date: today,
        krillion_prompt_id: promptId,
        answers,
        popularity_as_of: pop.asOf,
      }
      if (promptTexts[promptId]) row.prompt_text = promptTexts[promptId]

      const { error } = await supabase
        .from('prompts')
        .upsert(row, { onConflict: 'id' })
      if (error) errors.push(`upsert ${promptId}: ${error.message}`)
      else updated.push(promptId)
    }
  } catch (e) {
    errors.push(`popularity: ${e}`)
  }

  // Best-effort: also snapshot the day's score curve. Never let this fail the run.
  let curve = null
  try {
    curve = await snapshotCurve(supabase)
  } catch (e) {
    errors.push(`curve: ${e}`)
  }

  return NextResponse.json({ date: today, updated, archived, errors, curve })
}

function authorized(req: Request): boolean {
  const auth = req.headers.get('authorization')
  const secrets = [process.env.CRON_SECRET, process.env.KRILLION_FETCH_SECRET].filter(Boolean)
  const bearerOk = secrets.some((s) => auth === `Bearer ${s}`)
  const isVercelCron = req.headers.get('x-vercel-cron') === '1'
  return bearerOk || isVercelCron
}
