import { NextResponse } from 'next/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { fetchToday, fetchPopularity, type KrillionPopularity } from '@/lib/krillion/fetch'
import { snapshotCurve } from '@/lib/krillion/snapshot-curve'
import { findTierAction, fetchTieredAnswers, toSavedAnswers } from '@/lib/krillion/tiers'
import { loadAnswerList, saveAnswerList } from '@/lib/krillion/answer-lists'
import { logToPostHog } from '@/lib/posthog-logger'
import { getGameDate } from '@/lib/game-date'

// Runs a few times through the day (9am/12pm/3pm/11:50pm ET). Saves every answer Krillion
// accepts for each of today's prompts, with its tier and how many players gave it: the
// only source for the recap's answers and search. Krillion only hands these out for the
// current day, so if the day's last run fails for good, that day is lost. Each prompt is
// retried, and a run that couldn't save them all responds 500 so it shows up as failed.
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
  const saved: string[] = []
  let complete = false

  // The counts only decide which answers show first, so the lists are saved without them
  // if need be. (Krillion answers 403 until votes build up through the day.)
  let popularity: KrillionPopularity | null = null
  try {
    popularity = await retry(() => fetchPopularity(today))
  } catch (e) {
    errors.push(`popularity: ${e}`)
  }

  try {
    const { date, revision, prompts } = await retry(fetchToday)
    if (date !== today) throw new Error(`krillion is on ${date}, expected ${today}`)
    const actionId = await retry(findTierAction)

    // One at a time: a list can be 25MB+. One prompt failing doesn't stop the rest.
    for (const { id: promptId, text } of prompts) {
      const id = `${today}:${promptId}`
      try {
        const counts = popularity?.prompts[promptId]
        const tiered = await retry(() => fetchTieredAnswers(actionId, today, promptId, revision))
        const answers = toSavedAnswers(tiered, counts ?? await savedCounts(supabase, id))
        if (!answers.length) throw new Error('no usable answers')
        await retry(() => saveAnswerList(supabase, id, answers))
        saved.push(promptId)
      } catch (e) {
        errors.push(`answers ${promptId}: ${e}`)
      }

      // Keep the prompt itself fresh, and make sure it exists even if fetch-prompts missed.
      const { error } = await supabase.from('prompts').upsert({
        id,
        prompt_date: today,
        krillion_prompt_id: promptId,
        prompt_text: text,
        ...(popularity && { popularity_as_of: popularity.asOf }),
      }, { onConflict: 'id' })
      if (error) errors.push(`upsert ${promptId}: ${error.message}`)
    }
    complete = prompts.length > 0 && saved.length === prompts.length
  } catch (e) {
    errors.push(`today: ${e}`)
  }
  if (!complete) logToPostHog('error', 'answer lists not saved', { prompt_date: today, saved: saved.join(',') })

  // Best-effort: also snapshot the day's score curve. Never let this fail the run.
  let curve = null
  try {
    curve = await snapshotCurve(supabase)
  } catch (e) {
    errors.push(`curve: ${e}`)
  }

  return NextResponse.json({ date: today, saved, errors, curve }, { status: complete ? 200 : 500 })
}

async function retry<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run()
    } catch (e) {
      if (attempt >= attempts) throw e
      await new Promise(resolve => setTimeout(resolve, attempt * 1000))
    }
  }
}

// The counts from today's previous run, so a run without popularity doesn't lose them.
async function savedCounts(supabase: SupabaseClient, promptId: string): Promise<Record<string, number>> {
  const list = await loadAnswerList(supabase, promptId).catch(() => null)
  return Object.fromEntries((list ?? []).flatMap(a => (a.count === undefined ? [] : [[a.name, a.count]])))
}

function authorized(req: Request): boolean {
  const auth = req.headers.get('authorization')
  const secrets = [process.env.CRON_SECRET, process.env.KRILLION_FETCH_SECRET].filter(Boolean)
  const bearerOk = secrets.some((s) => auth === `Bearer ${s}`)
  const isVercelCron = req.headers.get('x-vercel-cron') === '1'
  return bearerOk || isVercelCron
}
