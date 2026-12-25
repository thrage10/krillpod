export type DiveStatus = { prompts: number; answered: number; total: number }

// Today's dive for the signed-in player: start it, pick it back up, or see how it went.
export default function TodaysDive({ prompts, answered, total, onOpen }: DiveStatus & { onOpen: () => void }) {
  const finished = prompts > 0 && answered >= prompts
  return (
    <div className="kp-panel p-5 mb-8">
      <div className="flex items-baseline justify-between mb-4">
        <p className="kp-foam uppercase tracking-wider text-xl">TODAY&apos;S DIVE</p>
        {finished && <p className="kp-pink text-2xl">{total} PTS</p>}
        {!finished && answered > 0 && <p className="kp-drift uppercase tracking-wider text-lg">{answered} OF {prompts} DONE</p>}
      </div>
      {prompts === 0 ? (
        <p className="kp-drift uppercase tracking-wider text-lg">
          TODAY&apos;S PROMPTS HAVEN&apos;T BEEN FETCHED YET. CHECK BACK SOON.
        </p>
      ) : (
        <button className={finished ? 'kp-btn-cyan' : 'kp-btn-pink'} onClick={onOpen}>
          {finished ? 'SEE YOUR RECAP' : answered > 0 ? 'CONTINUE DESCENT' : 'BEGIN DESCENT'}
        </button>
      )}
    </div>
  )
}
