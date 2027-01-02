import type { Answer, AnswerMatch, SavedAnswer } from '@/lib/types'

// Working with one prompt's full answer list. Pure: no fetching.

// The recap shows up to 8 answers per tier, so send spares for when the pod already said
// some of these.
const EXAMPLES_PER_TIER = 16
const MAX_MATCHES = 30
export const MIN_SEARCH_LENGTH = 2

export function pickExamples(list: SavedAnswer[]): Answer[] {
  const tiers = new Map<number, SavedAnswer[]>()
  for (const a of list) {
    if (!tiers.has(a.score)) tiers.set(a.score, [])
    tiers.get(a.score)!.push(a)
  }
  return [...tiers.values()].flatMap(tier => tier
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
    .slice(0, EXAMPLES_PER_TIER)
    .map(({ name, score, quip }) => ({ name, score, aliases: [], quip })))
}

// Ignore capitals, accents and punctuation.
export function normalize(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

// `keys` is the name then every alias, each between line breaks: "\nsnow\nsnowfall\n". A
// list can have over 500,000 aliases, and one string per answer is quick to look through.
export type AnswerIndex = { name: string; score: number; count: number; keys: string }[]

export function indexAnswers(list: SavedAnswer[]): AnswerIndex {
  return list.map(({ name, score, count, aliases }) => ({
    name, score, count: count ?? 0, keys: `\n${[name, ...aliases].map(normalize).join('\n')}\n`,
  }))
}

// Best first: the exact answer, then names that start with or contain the search, then
// aliases. Ties go to the answer more players gave.
export function searchAnswers(index: AnswerIndex, search: string): { matches: AnswerMatch[]; total: number } {
  const q = normalize(search)
  if (q.length < MIN_SEARCH_LENGTH) return { matches: [], total: 0 }

  const found: { entry: AnswerIndex[number]; rank: number; at: number }[] = []
  for (const entry of index) {
    const { keys } = entry
    const first = keys.indexOf(q)
    if (first < 0) continue
    const nameEnd = keys.indexOf('\n', 1)
    const exact = keys.indexOf(`\n${q}\n`)
    const starts = keys.indexOf(`\n${q}`)
    const inName = first < nameEnd
    const rank = exact === 0 ? 0 : exact > 0 ? 1 : starts === 0 ? 2 : inName ? 3 : starts > 0 ? 4 : 5
    found.push({ entry, rank, at: exact > 0 ? exact + 1 : inName ? 0 : starts > 0 ? starts + 1 : first })
  }
  found.sort((a, b) => a.rank - b.rank || b.entry.count - a.entry.count || a.entry.name.length - b.entry.name.length)

  return {
    total: found.length,
    matches: found.slice(0, MAX_MATCHES).map(({ entry: { name, score, keys }, at }) => ({
      name,
      score,
      // The alias that matched, when the name alone wouldn't explain it.
      alias: at > 0 ? keys.slice(keys.lastIndexOf('\n', at) + 1, keys.indexOf('\n', at)) : undefined,
    })),
  }
}
