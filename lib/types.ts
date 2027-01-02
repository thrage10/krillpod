export type Answer = {
  name: string
  score: number
  aliases: string[]
  verified?: boolean // score is Krillion's own (older rows hold a popularity guess)
  quip?: string
}

// An answer in a prompt's full list. `count` is how many players gave it, if known.
export type SavedAnswer = { name: string; score: number; aliases: string[]; quip?: string; count?: number }

// A search result. `alias` is set when that's what matched, not the name.
export type AnswerMatch = { name: string; score: number; alias?: string }

export type Prompt = {
  id: string
  prompt_date: string
  prompt_text: string
  answers: Answer[]
  fetched_at: string
}

export type User = {
  id: string
  nickname: string
  created_at: string
}

export type Group = {
  id: string
  name: string
  invite_code: string
  owner_id: string
  created_at: string
}

export type MatchResult =
  | { matched: true; answer: Answer; exact: boolean }
  | { matched: false }

// Display points per tier: 10/15/30/60/85/100. Deep Cut is worth 85.
// (Legacy 1-5 tier ids map to the same points; the DB was backfilled 80 -> 85.)
export const TIER_POINTS: Record<number, number> = {
  1: 10, 2: 30, 3: 60, 4: 85, 5: 100,
  10: 10, 15: 15, 30: 30, 60: 60, 85: 85, 100: 100,
}

export const TIER_LABELS: Record<number, string> = {
  1: 'Plankton', 2: 'Schooler', 3: 'Rare', 4: 'Deep Cut', 5: 'One in a Krillion',
  10: 'Plankton', 15: 'Too Clever', 30: 'Schooler', 60: 'Rare', 85: 'Deep Cut', 100: 'One in a Krillion',
}

// Krillion's own tier colors (--tier-* in their CSS).
export const TIER_COLORS: Record<number, string> = {
  10: '#8fa3c4',
  15: '#ff9f43',
  30: '#4de3ff',
  60: '#ff5252',
  85: '#9d7bff',
  100: '#ffd166',
}
export const MISS_COLOR = '#5d739c' // no answer or no match

export const MAX_DAY_SCORE = 700 // 7 rounds x 100

// How many players scored in each equal slice of 0..MAX_DAY_SCORE.
export type ScoreCurve = { betterThan: number; dist: number[] }
