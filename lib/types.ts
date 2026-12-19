export type Answer = {
  name: string
  score: number
  aliases: string[]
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
  deadline: string | null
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

export const TIER_LABELS: Record<number, string> = {
  10:  'Plankton',
  30:  'Schooler',
  60:  'Rare',
  80:  'Deep Cut',
  100: 'Krillion',
}
