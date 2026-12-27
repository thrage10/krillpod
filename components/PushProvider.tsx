'use client'

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import InstallGuide from '@/components/InstallGuide'
import PushSettings, { PUSH_CHOICES } from '@/components/PushSettings'
import { getLocalUser } from '@/lib/identity'
import { getPushState, rememberChoice, rememberedChoice, turnOffPush, turnOnPush, type PushChoice, type PushState } from '@/lib/push-client'

type Push = {
  /** The current setting's name, or null where the browser can't do notifications. */
  label: string | null
  /** True while notifications are off without this player having picked "Off". */
  undecided: boolean
  openSettings: () => void
}

const PushContext = createContext<Push>({ label: null, undecided: false, openSettings: () => {} })
export const usePush = () => useContext(PushContext)

// Holds this device's notification setting, and the choices (or, on an iPhone that
// hasn't installed the app yet, the install steps) that anything below can open.
export default function PushProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PushState | null>(null)
  const [choseOff, setChoseOff] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const user = getLocalUser()
    if (!user) return
    let live = true
    getPushState(user.id)
      .catch((): PushState => 'off')
      .then(next => {
        if (!live) return
        setChoseOff(rememberedChoice(user.id) === 'off')
        setState(next)
      })
    return () => { live = false }
  }, [])

  async function choose(choice: PushChoice) {
    const user = getLocalUser()
    if (!user) return
    setBusy(true)
    setFailed(false)
    try {
      const next = choice === 'off' ? await turnOffPush() : await turnOnPush(user.id, choice)
      setState(next)
      if (next === choice) {
        rememberChoice(user.id, choice)
        setChoseOff(choice === 'off')
      }
    } catch { setFailed(true) } finally { setBusy(false) }
  }

  const choice = state === 'all' || state === 'higher_scores' ? state : 'off'
  const supported = state !== null && state !== 'unsupported'
  const push: Push = {
    label: supported ? PUSH_CHOICES.find(c => c.value === choice)!.title : null,
    undecided: state === 'needs-install' || (state === 'off' && !choseOff),
    openSettings: () => { setFailed(false); setOpen(true) },
  }

  return (
    <PushContext value={push}>
      {children}
      {open && (state === 'needs-install'
        ? <InstallGuide onClose={() => setOpen(false)} />
        : <PushSettings choice={choice} blocked={state === 'blocked'} busy={busy} failed={failed} onChoose={choose} onClose={() => setOpen(false)} />)}
    </PushContext>
  )
}
