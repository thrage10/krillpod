import type { ReactNode } from 'react'
import DepthChart from '@/components/DepthChart'
import DiveDetails from '@/components/DiveDetails'
import PodAwards from '@/components/PodAwards'
import ScoreCurve from '@/components/ScoreCurve'
import { podAwards } from '@/lib/awards'
import { answersByRound, type Day } from '@/lib/day'

// How a day went: the score curve, the group's table, then one player's dive in full.
// `selectedId` is whose dive that is, usually your own.
export default function DayRecap({ day, isToday, myUserId, selectedId, table, members }: {
  day: Day
  isToday: boolean
  myUserId: string | undefined
  selectedId: string | undefined
  table?: ReactNode
  members?: ReactNode
}) {
  const player = day.players.find(p => p.userId === selectedId)
  const isMine = selectedId === myUserId
  const whose = isMine ? 'YOUR' : `${player?.nickname.toUpperCase()}'S`
  const average = day.players.length > 1
    ? day.players.reduce((sum, p) => sum + p.total, 0) / day.players.length
    : null

  return (
    <>
      <div className="max-w-md mx-auto">
        {player && (
          <p className="kp-drift tracking-wider uppercase text-lg mb-4">
            {whose} SCORE: <span className="kp-pink">{player.total} PTS</span>
          </p>
        )}
        {/* The curve is the day's whole-population distribution, so it shows even when
            the viewer didn't play that day. Today comes live from Krillion; past days
            read the daily snapshot and render nothing only if never snapshotted. */}
        <ScoreCurve
          score={player ? player.total : undefined}
          label={player ? (isMine ? 'YOU' : player.nickname.toUpperCase()) : undefined}
          pod={(player ? day.players.filter(p => p !== player) : day.players).map(p => ({ ...p, isMe: p.userId === myUserId }))}
          podAverage={average}
          date={day.date}
        />
      </div>
      {table}
      <div className="max-w-md mx-auto">
        <PodAwards awards={podAwards(answersByRound(day))} myUserId={myUserId} />
        {player && (
          <div id="dive" style={{ scrollMarginTop: '16px' }}>
            {/* Keyed by player so opened prompts don't carry over */}
            <DiveDetails key={player.userId} day={day} player={player} title={`${whose} DIVE`} myUserId={myUserId} />
          </div>
        )}
        {player && <DepthChart scores={player.rounds.map(r => r?.score ?? null)} />}
        {isToday && members}
      </div>
    </>
  )
}
