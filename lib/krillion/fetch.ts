import { KRILLION_URL } from '@/lib/krillion/site'

const BASE = `${KRILLION_URL}/api`

export type KrillionToday = {
  date: string
  dayNumber: number
  resetsAt: string
  revision: string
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
