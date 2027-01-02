// GET /api/answers?prompt=2027-01-01:p1[&user=<id>][&q=snow] — a prompt's answers for the
// recap: the most popular in each tier, or with `q`, a search of everything Krillion
// accepted. Today's are only for players who have finished today's dive.
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getGameDate } from '@/lib/game-date'
import { getAnswerIndex, getExamples } from '@/lib/krillion/answer-lists'
import { searchAnswers } from '@/lib/krillion/answer-search'

const MAX_SEARCH_LENGTH = 100

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const promptId = params.get('prompt') ?? ''
  const q = params.get('q')
  if (!/^\d{4}-\d{2}-\d{2}:p\d+$/.test(promptId) || (q && q.length > MAX_SEARCH_LENGTH)) {
    return NextResponse.json({ error: 'bad request' }, { status: 400 })
  }

  const date = promptId.split(':')[0]
  const isPast = date < getGameDate()
  try {
    if (!isPast && !(await finishedDive(params.get('user'), date))) {
      return NextResponse.json({ error: 'finish the dive first' }, { status: 403 })
    }
    if (q === null) return NextResponse.json(await getExamples(promptId, !isPast))

    const index = await getAnswerIndex(promptId)
    if (!index) return NextResponse.json({ error: 'no list for this prompt' }, { status: 404 })
    return NextResponse.json(searchAnswers(index, q))
  } catch (e) {
    console.error('answers unavailable', promptId, e)
    return NextResponse.json({ error: 'answers unavailable' }, { status: 503 })
  }
}

async function finishedDive(userId: string | null, date: string): Promise<boolean> {
  if (!userId) return false
  const supabase = await createClient()
  const [prompts, answered] = await Promise.all([
    supabase.from('prompts').select('*', { count: 'exact', head: true }).eq('prompt_date', date),
    supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('prompt_date', date).eq('user_id', userId),
  ])
  if (prompts.error || answered.error) throw prompts.error ?? answered.error
  return !!prompts.count && (answered.count ?? 0) >= prompts.count
}
