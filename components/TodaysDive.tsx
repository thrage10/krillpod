export type DiveStatus = { prompts: number; answered: number; total: number }

// Today's dive for the signed-in player: start it, pick it back up, or see how it went.
export default function TodaysDive({ prompts, answered, total, onOpen }: DiveStatus & { onOpen: () => void }) {
  const finished = prompts > 0 && answered >= prompts
  // Neon-red call-to-action box only when today's dive hasn't been started yet.
  const notDived = prompts > 0 && answered === 0
  return (
    <div
      className={notDived ? 'p-5 mb-8' : 'kp-panel p-5 mb-8'}
      style={notDived ? { border: '2px solid #ff4444', boxShadow: '0 0 20px #ff444433' } : undefined}
    >
      <div className="flex items-baseline justify-between mb-4">
        <p className={`uppercase tracking-wider text-xl${notDived ? '' : ' kp-foam'}`} style={notDived ? { color: '#ff4444' } : undefined}>TODAY&apos;S DIVE</p>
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
