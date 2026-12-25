import type { createClient } from '@/lib/supabase/client'
import type { PodAnswer } from '@/lib/awards'

type Supabase = ReturnType<typeof createClient>

export type DayPlayer = {
  userId: string
  nickname: string
  total: number
  // One entry per prompt; null if they haven't reached it. A timed-out prompt has an
  // empty answer and no score.
  rounds: ({ answer: string; score: number | null; timeMs: number | null } | null)[]
}

// One day's puzzle and how some set of players did on it, best first.
export type Day = { date: string; prompts: { id: string; text: string }[]; players: DayPlayer[] }

export async function fetchDay(supabase: Supabase, date: string, userIds: string[]): Promise<Day> {
  const [prompts, answers] = await Promise.all([
    supabase.from('prompts').select('id, prompt_text').eq('prompt_date', date).order('krillion_prompt_id'),
    supabase
      .from('submissions')
      .select('user_id, round, matched_answer, raw_answer, score, time_ms, users(nickname)')
      .eq('prompt_date', date)
      .in('user_id', userIds),
  ])
  if (prompts.error) throw prompts.error
  if (answers.error) throw answers.error

  const players = new Map<string, DayPlayer>()
  for (const a of answers.data) {
    // Typed as an array, but a to-one join returns a single row.
    const { nickname } = (a.users as unknown as { nickname: string } | null) ?? { nickname: '?' }
    const p: DayPlayer = players.get(a.user_id) ?? { userId: a.user_id, nickname, total: 0, rounds: prompts.data.map(() => null) }
    p.total += a.score ?? 0
    p.rounds[a.round - 1] = { answer: a.matched_answer ?? a.raw_answer, score: a.score, timeMs: a.time_ms }
    players.set(a.user_id, p)
  }
  return {
    date,
    prompts: prompts.data.map(p => ({ id: p.id, text: p.prompt_text })),
    players: [...players.values()].sort((a, b) => b.total - a.total),
  }
}

export const answeredCount = (player: DayPlayer | undefined) => player?.rounds.filter(Boolean).length ?? 0

// Everyone's answer to each prompt, keyed by round, best first.
export function answersByRound(day: Day): Record<number, PodAnswer[]> {
  return Object.fromEntries(day.prompts.map((_, i) => [
    i + 1,
    day.players
      .map(({ userId, nickname, rounds }) => ({
        userId,
        nickname,
        answer: rounds[i]?.answer ?? null,
        score: rounds[i]?.score ?? null,
        timeMs: rounds[i]?.timeMs ?? null,
        recorded: !!rounds[i],
      }))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0)),
  ]))
}
