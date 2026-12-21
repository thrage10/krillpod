import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { fetchToday, fetchPopularity, buildAnswerBank } from '@/lib/krillion/fetch'
import { getGameDate } from '@/lib/game-date'

// Runs twice daily via Vercel Cron:
//   05:10 UTC — game reset, fetch new prompts + early answer bank
//   23:50 UTC — fetch final popularity snapshot before next reset
export async function GET(req: Request) {
  const auth = req.headers.get('authorization')
  const isVercelCron = req.headers.get('x-vercel-cron') === '1'
  if (!isVercelCron && auth !== `Bearer ${process.env.KRILLION_FETCH_SECRET}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const today = getGameDate()
  const errors: string[] = []
  const upserted: string[] = []

  // Fetch today's prompt texts
  let promptTexts: Record<string, string> = {}
  try {
    const todayData = await fetchToday()
    for (const p of todayData.prompts) {
      promptTexts[p.id] = p.text
    }
  } catch (e) {
    errors.push(`today: ${e}`)
  }

  // Fetch today's answer popularity
  try {
    const pop = await fetchPopularity(today)

    for (const [promptId, counts] of Object.entries(pop.prompts)) {
      const answers = buildAnswerBank(counts)
      const text = promptTexts[promptId] ?? null

      const row: Record<string, unknown> = {
        id: `${today}:${promptId}`,
        prompt_date: today,
        krillion_prompt_id: promptId,
        answers,
        popularity_as_of: pop.asOf,
      }
      if (text) row.prompt_text = text

      const { error } = await supabase
        .from('prompts')
        .upsert(row, { onConflict: 'id' })

      if (error) errors.push(`upsert ${promptId}: ${error.message}`)
      else upserted.push(promptId)
    }
  } catch (e) {
    errors.push(`popularity: ${e}`)
  }

  return NextResponse.json({ date: today, upserted, errors })
}
