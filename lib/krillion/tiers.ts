import type { Answer } from '@/lib/types'
import { KRILLION_URL } from '@/lib/krillion/site'

// Krillion's real tier for every answer to a prompt, from the same call its own
// results page makes when you tap a round. It is a Next.js server action, not a
// public API: its id can change whenever Krillion deploys, so we look the id up
// in their site code on every run. It only returns the current day's prompts.

const SITE = KRILLION_URL
const ACTION_NAME = 'renderDailyAnswerRound'

// Krillion tier -> points, matching TIER_POINTS.
const TIER_SCORE: Record<string, number> = { plankton: 10, tooclever: 15, schooler: 30, rare: 60, deepcut: 85, krillion: 100 }

// The recap shows up to 8 answers per tier, so keep spares for when the pod already
// said some of these. The full list can be 10,000+.
const KEEP_PER_TIER = 16

type TieredAnswer = { answer: string; displayAnswer?: string; tier: string; quip?: string }

export async function findTierAction(): Promise<string> {
  const page = await fetch(SITE, { cache: 'no-store' })
  if (!page.ok) throw new Error(`krillion home returned ${page.status}`)
  const html = await page.text()
  const scripts = [...new Set([...html.matchAll(/src="(\/_next\/static\/[^"]+\.js[^"]*)"/g)].map(m => m[1]))]
  const pattern = new RegExp(`"([0-9a-f]{40,})"[^"]*"${ACTION_NAME}"`)
  for (const src of scripts) {
    const res = await fetch(SITE + src.replaceAll('&amp;', '&'), { cache: 'no-store' })
    const id = res.ok ? (await res.text()).match(pattern)?.[1] : undefined
    if (id) return id
  }
  throw new Error(`${ACTION_NAME} not found in krillion's site code`)
}

export async function fetchTieredAnswers(actionId: string, date: string, promptId: string, revision: string): Promise<TieredAnswer[]> {
  const res = await fetch(SITE, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'next-action': actionId, accept: 'text/x-component', 'content-type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify([date, promptId, null, 'web', revision]),
  })
  if (!res.ok) throw new Error(`tiers returned ${res.status}`)

  // The response is React's wire format: one `id:json` row per line.
  for (const line of (await res.text()).split('\n')) {
    if (!line.includes('"tier"')) continue
    const props = JSON.parse(line.slice(line.indexOf(':') + 1))?.[3]
    if (Array.isArray(props?.answers) && props.answers.length > 0) return props.answers
  }
  throw new Error('no tiered answers in response')
}

// The most popular few answers in each tier. `counts` is how many players gave each.
export function pickExamples(answers: TieredAnswer[], counts: Record<string, number>): Answer[] {
  // React's wire format writes missing values as "$undefined".
  const text = (v?: string) => (v && !v.startsWith('$') ? v : undefined)
  return Object.entries(TIER_SCORE).flatMap(([tier, score]) =>
    answers
      .filter(a => a.tier === tier && text(a.answer))
      .sort((a, b) => (counts[b.answer] ?? 0) - (counts[a.answer] ?? 0))
      .slice(0, KEEP_PER_TIER)
      .map(a => ({ name: text(a.displayAnswer) ?? a.answer, score, aliases: [], verified: true, quip: text(a.quip) }))
  )
}
