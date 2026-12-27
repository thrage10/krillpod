'use client'

import { useEffect, useState } from 'react'
import InstallGuide from '@/components/InstallGuide'
import PushSettings, { PUSH_CHOICES } from '@/components/PushSettings'
import { getPushState, turnOffPush, turnOnPush, type PushChoice, type PushState } from '@/lib/push-client'

const BELL = [
  '.....#.....',
  '...#####...',
  '..#######..',
  '..#######..',
  '..#######..',
  '..#######..',
  '.#########.',
  '###########',
  '...........',
  '....###....',
]

const Bell = () => (
  <svg viewBox="0 0 11 10" width="16.5" height="15" fill="#4de3ff" shapeRendering="crispEdges" aria-hidden="true" style={{ display: 'inline-block', verticalAlign: '-1px', marginRight: '8px' }}>
    {BELL.flatMap((row, y) => [...row].map((cell, x) => cell === '#' && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" />))}
  </svg>
)

// Turns "a podmate finished" notifications on for this device, then shows which ones
// are on. Renders nothing where the browser can't do push. On an iPhone that hasn't
// installed the app yet, the same button explains how to install it.
export default function PushToggle({ userId }: { userId: string }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState<'guide' | 'settings' | null>(null)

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

  const note = 'kp-drift uppercase tracking-wider text-lg'
  // One quiet line, padded so it's still easy to tap.
  const line = { className: `${note} cursor-pointer px-3 py-2`, style: { background: 'none', border: 'none', fontFamily: 'var(--font-vt323), monospace' } }
  const choice = state === 'all' || state === 'beaten' ? state : 'off'
  return (
    <div className="-mt-4 mb-4 text-center">
      {state === 'blocked' && (
        <p className={note}>NOTIFICATIONS ARE BLOCKED. ALLOW THEM IN YOUR DEVICE SETTINGS.</p>
      )}
      {(state === 'off' || state === 'needs-install') && (
        <button
          {...line}
          disabled={busy}
          onClick={() => (state === 'needs-install' ? setOpen('guide') : choose('all'))}
        >
          <Bell />
          <span className="kp-cyan">{busy ? 'TURNING ON...' : 'NOTIFY ME WHEN MY POD DIVES'}</span>
        </button>
      )}
      {choice !== 'off' && (
        <button
          {...line}
          onClick={() => { setFailed(false); setOpen('settings') }}
        >
          <Bell />
          NOTIFICATIONS: <span className="kp-cyan">{PUSH_CHOICES.find(c => c.value === choice)?.title}</span> ▸
        </button>
      )}
      {failed && open !== 'settings' && <p className="kp-pink tracking-wider text-lg mt-2">THAT DIDN&apos;T WORK. TRY AGAIN.</p>}
      {open === 'guide' && <InstallGuide onClose={() => setOpen(null)} />}
      {open === 'settings' && (
        <PushSettings choice={choice} busy={busy} failed={failed} onChoose={choose} onClose={() => setOpen(null)} />
      )}
    </div>
  )
}
