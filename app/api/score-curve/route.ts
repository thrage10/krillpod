// GET /api/score-curve?score=305 — today's score distribution across all Krillion
// players, and the share of them this score beats. Shown on the dive-complete recap.
// Krillion only answers for the current day.
import { randomUUID } from 'node:crypto'
import { cacheLife } from 'next/cache'
import { NextResponse } from 'next/server'
import { getGameDate } from '@/lib/game-date'
import { fetchToday } from '@/lib/krillion/fetch'
import { MAX_DAY_SCORE, type ScoreCurve } from '@/lib/types'

export async function GET(req: Request) {
  const score = Number(new URL(req.url).searchParams.get('score') || NaN)
  if (!Number.isInteger(score) || score < 0 || score > MAX_DAY_SCORE) {
    return NextResponse.json({ error: 'bad score' }, { status: 400 })
  }
  try {
    return NextResponse.json(await fetchCurve(getGameDate(), score))
  } catch {
    return NextResponse.json({ error: 'curve unavailable' }, { status: 503 })
  }
}

// Shared by everyone with the same score, so Krillion gets one call per score every
// 15 minutes at most. Throws on failure so that errors are never cached.
async function fetchCurve(date: string, score: number): Promise<ScoreCurve> {
  'use cache: remote'
  cacheLife({ stale: 300, revalidate: 900, expire: 3600 })

  const today = await fetchToday()
  if (today.date !== date) throw new Error('krillion is on a different day')

  const res = await fetch('https://krillion.io/api/today/complete', {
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
