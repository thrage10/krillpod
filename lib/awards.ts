// The day's pod awards, worked out from everyone's answers. Pure: no fetching.
import { TIER_LABELS, TIER_POINTS } from '@/lib/types'

export type PodAnswer = {
  userId: string
  nickname: string
  answer: string | null
  score: number | null
  timeMs: number | null
  recorded: boolean // false when they have no row for this round (e.g. still diving)
}

export type Award = { title: string; winners: { userId: string; nickname: string }[]; detail: string }

type Player = { userId: string; nickname: string; plankton: number; blanks: number; wins: number }

// An award shared by more people than this isn't worth giving.
const MAX_WINNERS = 2

// Everyone tied for the best value, or none if it's under `min` or too widely shared.
function leaders<T>(items: T[], value: (item: T) => number, min = -Infinity): T[] {
  const best = Math.max(...items.map(value))
  if (items.length === 0 || best < min) return []
  const top = items.filter(i => value(i) === best)
  return top.length <= MAX_WINNERS ? top : []
}

export function podAwards(byRound: Record<number, PodAnswer[]>): Award[] {
  const rounds = Object.entries(byRound).map(([round, answers]) => ({ round: Number(round), answers }))
  const players = new Map<string, Player>()
  for (const { answers } of rounds) {
    for (const a of answers) {
      const p = players.get(a.userId) ?? { userId: a.userId, nickname: a.nickname, plankton: 0, blanks: 0, wins: 0 }
      if (a.recorded && !a.score) p.blanks++
      if (TIER_POINTS[a.score ?? 0] === 10) p.plankton++
      players.set(a.userId, p)
    }
    const [first] = leaders(answers, a => a.score ?? 0, 1)
    const outright = first && answers.filter(a => a.score === first.score).length === 1
    if (outright) players.get(first.userId)!.wins++
  }
  if (players.size < 2) return []

  const scored = rounds.flatMap(({ round, answers }) => answers.filter(a => a.answer && a.score).map(a => ({ ...a, round })))
  const everyone = [...players.values()]
  const awards: Award[] = []
  // `winners` can hold one person twice (two equally good answers): name them once.
  const give = (title: string, winners: { userId: string; nickname: string }[], detail: string) => {
    if (winners.length === 0) return
    const unique = [...new Map(winners.map(w => [w.userId, { userId: w.userId, nickname: w.nickname }])).values()]
    awards.push({ title, winners: unique, detail })
  }

  const deepest = leaders(scored, a => a.score!, 60)
  give('DEEPEST DIVE', deepest, deepest.map(a => a.answer).join(' & ') + (deepest[0] ? ` · ${TIER_LABELS[deepest[0].score!]}` : ''))

  const most = leaders(everyone, p => p.wins, 2)
  give('TOP OF THE POD', most, `Best answer on ${most[0]?.wins} prompts`)

  // The rarest answer that more than one person gave.
  const shared = rounds
    .flatMap(({ answers }) => {
      const same = new Map<string, PodAnswer[]>()
      for (const a of answers) {
        if (!a.answer || !a.score) continue
        const key = a.answer.toLowerCase()
        same.set(key, [...(same.get(key) ?? []), a])
      }
      return [...same.values()].filter(group => group.length > 1)
    })
    .sort((a, b) => b[0].score! - a[0].score!)[0]
  if (shared) give('SAME BRAIN', shared, `${shared.length === 2 ? 'Both' : `All ${shared.length}`} said ${shared[0].answer}`)

  const quickest = leaders(scored.filter(a => a.timeMs != null), a => -a.timeMs!)
  give('QUICK DRAW', quickest, quickest.map(a => a.answer).join(' & ') + ` in ${Math.round((quickest[0]?.timeMs ?? 0) / 1000)}s`)

  const basic = leaders(everyone, p => p.plankton, 2)
  give('PLANKTON EATER', basic, `${basic[0]?.plankton} plankton answers`)

  const lost = leaders(everyone, p => p.blanks, 2)
  give('LOST AT SEA', lost, `${lost[0]?.blanks} prompts with no score`)

  return awards
}
