import type { Answer } from '@/lib/types'

const BASE = 'https://krillion.io/api'

export type KrillionToday = {
  date: string
  dayNumber: number
  resetsAt: string
  prompts: Array<{ id: string; text: string }>
}

export type KrillionPopularity = {
  date: string
  asOf: string
  prompts: Record<string, Record<string, number>>
}

export async function fetchToday(): Promise<KrillionToday> {
  const res = await fetch(`${BASE}/today`, { next: { revalidate: 0 } })
  if (!res.ok) throw new Error(`/api/today returned ${res.status}`)
  return res.json()
}

export async function fetchPopularity(date: string): Promise<KrillionPopularity> {
  const res = await fetch(`${BASE}/answer-popularity?date=${date}`, { next: { revalidate: 0 } })
  if (!res.ok) throw new Error(`/api/answer-popularity returned ${res.status}`)
  return res.json()
}

// Krillion tiers: Plankton +10, Schooler +30, Rare +60, Deep Cut +85, Krillion +100
// Prompts have many valid answers so popular ones typically get 1-4% of total votes.
// Thresholds are set to match Krillion's observed tier assignments.
function scoreFromShare(share: number): number {
  if (share >= 0.10)   return 10  // Plankton  (≥10%)
  if (share >= 0.01)   return 30  // Schooler  (1–10%)
  if (share >= 0.001)  return 60  // Rare      (0.1–1%)
  if (share >= 0.0001) return 85  // Deep Cut  (0.01–0.1%)
  return 100                       // Krillion  (<0.01%)
}

export function buildAnswerBank(counts: Record<string, number>): Answer[] {
  const total = Object.values(counts).reduce((s, c) => s + c, 0)
  if (total === 0) return []

  return Object.entries(counts).map(([name, count]) => ({
    name,
    score: scoreFromShare(count / total),
    aliases: [],
  }))
}
