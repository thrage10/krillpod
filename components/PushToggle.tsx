'use client'

import { useEffect, useState } from 'react'
import InstallGuide from '@/components/InstallGuide'
import PushSettings, { PUSH_CHOICES } from '@/components/PushSettings'
import { getPushState, turnOffPush, turnOnPush, type PushChoice, type PushState } from '@/lib/push-client'

const BELL_ON = ['.....#.....', '...#####...', '..#######..', '..#######..', '..#######..', '..#######..', '.#########.', '###########', '...........', '....###....']
const BELL_OFF = ['.....#.....', '...##.##...', '..#.....#..', '..#.....#..', '..#.....#..', '..#.....#..', '.#.......#.', '###########', '...........', '....###....']

// A bell for "a podmate finished" notifications on this device: lit when they're on.
// Tapping it opens the choices or, on an iPhone that hasn't installed the app yet, how
// to install it. Renders nothing where the browser can't do push.
export default function PushToggle({ userId }: { userId: string }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let live = true
    getPushState(userId)
      .then(next => { if (live) setState(next) })
      .catch(() => { if (live) setState('off') })
    return () => { live = false }
  }, [userId])

  async function choose(choice: PushChoice) {
    setBusy(true)
    setFailed(false)
    try {
      setState(choice === 'off' ? await turnOffPush() : await turnOnPush(userId, choice))
    } catch { setFailed(true) } finally { setBusy(false) }
  }

  if (!state || state === 'unsupported') return null

  const choice = state === 'all' || state === 'beaten' ? state : 'off'
  const on = choice !== 'off'
  return (
    <>
      <button
        aria-label={`Notifications: ${PUSH_CHOICES.find(c => c.value === choice)?.title}`}
        onClick={() => { setFailed(false); setOpen(true) }}
        // Same size and offset as BackChevron, which it sits across from.
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', width: '44px', height: '44px', margin: '-12px 0 0', background: 'none', border: 'none', cursor: 'pointer' }}
      >
        <svg viewBox="0 0 11 10" width="22" height="20" fill={on ? '#4de3ff' : '#7d93b8'} shapeRendering="crispEdges" aria-hidden="true" style={on ? { filter: 'drop-shadow(0 0 6px #4de3ff8c)' } : undefined}>
          {(on ? BELL_ON : BELL_OFF).flatMap((row, y) => [...row].map((cell, x) => cell === '#' && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />))}
        </svg>
      </button>
      {open && (state === 'needs-install'
        ? <InstallGuide onClose={() => setOpen(false)} />
        : <PushSettings choice={choice} blocked={state === 'blocked'} busy={busy} failed={failed} onChoose={choose} onClose={() => setOpen(false)} />)}
    </>
  )
}
