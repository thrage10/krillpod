export type Answer = {
  name: string
  score: number
  aliases: string[]
  verified?: boolean // score is Krillion's own (older rows hold a popularity guess)
  quip?: string
}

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

export type Room = {
  id: string
  group_id: string
  prompt_id: string
  prompt_date: string | null
  prompt_ids: string[]
  current_round: number
  mode: 'sync' | 'async'
  status: 'lobby' | 'active' | 'revealed'
  host_id: string
  created_at: string
  started_at: string | null
  round_started_at: string | null
  revealed_at: string | null
}

export type Submission = {
  id: string
  room_id: string
  user_id: string
  raw_answer: string
  matched_answer: string | null
  score: number | null
  time_ms: number | null
  submitted_at: string
}

export type MatchResult =
  | { matched: true; answer: Answer; exact: boolean }
  | { matched: false }

// DB stores tier as 1-5; display as points (10/30/60/80/100)
export const TIER_POINTS: Record<number, number> = {
  1: 10, 2: 30, 3: 60, 4: 80, 5: 100,
  10: 10, 30: 30, 60: 60, 80: 80, 100: 100,
}

export const TIER_LABELS: Record<number, string> = {
  1: 'Plankton', 2: 'Schooler', 3: 'Rare', 4: 'Deep Cut', 5: 'Krillion',
  10: 'Plankton', 30: 'Schooler', 60: 'Rare', 80: 'Deep Cut', 100: 'Krillion',
}
