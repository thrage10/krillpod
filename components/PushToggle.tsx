'use client'

import { useEffect, useState } from 'react'
import InstallGuide from '@/components/InstallGuide'
import { getPushState, turnOffPush, turnOnPush, type PushState } from '@/lib/push-client'

// Turns "a podmate finished" notifications on or off for this device. Renders nothing
// where the browser can't do push. On an iPhone that hasn't installed the app yet, the
// same button explains how to install it.
export default function PushToggle({ userId }: { userId: string }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)

  useEffect(() => {
    let live = true
    getPushState(userId)
      .then(next => { if (live) setState(next) })
      .catch(() => { if (live) setState('off') })
    return () => { live = false }
  }, [userId])

  async function change(action: () => Promise<PushState>) {
    setBusy(true)
    setFailed(false)
    try { setState(await action()) } catch { setFailed(true) } finally { setBusy(false) }
  }

  if (!state || state === 'unsupported') return null

  const note = 'kp-drift uppercase tracking-wider text-lg'
  return (
    <div className="mb-8 text-center">
      {state === 'blocked' && (
        <p className={note}>NOTIFICATIONS ARE BLOCKED. ALLOW THEM IN YOUR DEVICE SETTINGS.</p>
      )}
      {(state === 'off' || state === 'needs-install') && (
        <button
          className="kp-btn-cyan"
          disabled={busy}
          onClick={() => (state === 'needs-install' ? setGuideOpen(true) : change(() => turnOnPush(userId)))}
        >
          {busy ? 'TURNING ON...' : 'NOTIFY ME WHEN MY POD DIVES'}
        </button>
      )}
      {state === 'on' && (
        <button
          className={`${note} cursor-pointer`}
          style={{ background: 'none', border: 'none', fontFamily: 'var(--font-vt323), monospace' }}
          disabled={busy}
          onClick={() => change(async () => { await turnOffPush(); return 'off' })}
        >
          NOTIFICATIONS ON · TURN OFF
        </button>
      )}
      {guideOpen && <InstallGuide onClose={() => setGuideOpen(false)} />}
      {failed && <p className="kp-pink tracking-wider text-lg mt-2">THAT DIDN&apos;T WORK. TRY AGAIN.</p>}
    </div>
  )
}
