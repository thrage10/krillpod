// GET /api/score-curve?score=305[&date=YYYY-MM-DD] — the day's score distribution
// across all Krillion players, and the share of them this score beats. Shown on the
// dive recap. For today this comes live from Krillion (which only answers for the
// current day); for a past date it comes from the daily snapshot in score_curves,
// with the share recomputed from the stored distribution.
import { randomUUID } from 'node:crypto'
import { cacheLife } from 'next/cache'
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getGameDate } from '@/lib/game-date'
import { fetchToday } from '@/lib/krillion/fetch'
import { KRILLION_URL } from '@/lib/krillion/site'
import { MAX_DAY_SCORE, type ScoreCurve } from '@/lib/types'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const score = Number(url.searchParams.get('score') || NaN)
  const date = url.searchParams.get('date') || getGameDate()
  if (!Number.isInteger(score) || score < 0 || score > MAX_DAY_SCORE) {
    return NextResponse.json({ error: 'bad score' }, { status: 400 })
  }
  try {
    const curve = date === getGameDate() ? await fetchCurve(date, score) : await storedCurve(date, score)
    return NextResponse.json(curve)
  } catch {
    return NextResponse.json({ error: 'curve unavailable' }, { status: 503 })
  }
}

// A past day's snapshot. The stored distribution is fixed, so the share this score
// beats is computed from it here rather than asked of Krillion.
async function storedCurve(date: string, score: number): Promise<ScoreCurve> {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
  const { data, error } = await supabase.from('score_curves').select('dist').eq('prompt_date', date).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('no snapshot for date')
  const dist = data.dist as number[]
  return { betterThan: betterThanFromDist(dist, score), dist }
}

// Share of players this score beats, read off the bucketed distribution. Buckets
// split 0..MAX_DAY_SCORE evenly; the score's own bucket is counted proportionally.
function betterThanFromDist(dist: number[], score: number): number {
  const total = dist.reduce((a, b) => a + b, 0)
  if (total === 0) return 0
  const pos = (score / MAX_DAY_SCORE) * dist.length
  let below = 0
  for (let i = 0; i < dist.length; i++) {
    if (pos >= i + 1) below += dist[i]
    else if (pos > i) below += dist[i] * (pos - i)
  }
  return (below / total) * 100
}

// Shared by everyone with the same score, so Krillion gets one call per score every
// 15 minutes at most. Throws on failure so that errors are never cached.
async function fetchCurve(date: string, score: number): Promise<ScoreCurve> {
  'use cache: remote'
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 })

  const today = await fetchToday()
  if (today.date !== date) throw new Error('krillion is on a different day')

  const res = await fetch(`${KRILLION_URL}/api/today/complete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // record: false — only look the curve up, don't count this as a play.
    body: JSON.stringify({ date, revision: today.revision, playerId: randomUUID(), score, record: false }),
  })
  if (!res.ok) throw new Error(`krillion complete ${res.status}`)
  const { betterThan, dist } = await res.json()
  if (typeof betterThan !== 'number' || !Array.isArray(dist) || !dist.some((n: number) => n > 0)) {
    throw new Error('no curve in response')
  }
  return { betterThan, dist }
}
