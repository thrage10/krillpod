'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import posthog from 'posthog-js'
import { usePush } from '@/components/PushProvider'
import { clearLocalUser, getLocalUser } from '@/lib/identity'
import { turnOffPush } from '@/lib/push-client'

const ROW = 'flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-2xl uppercase tracking-wider cursor-pointer hover:bg-[#16304a] focus-visible:bg-[#16304a] outline-none'
const RULE = '1px solid #1b3050'

// Slides in from the right, the full height of the screen. First mounted on opening, so
// the saved player is never read while prerendering, then kept so it can slide back out.
function MenuPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const router = useRouter()
  const push = usePush()
  useEffect(() => { if (open) dialog.current?.showModal() }, [open])

  const pick = (action: () => void) => () => { dialog.current?.close(); action() }

  function switchUser() {
    posthog.capture('user_switched')
    turnOffPush().catch(() => {})
    clearLocalUser()
    router.replace('/')
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Menu"
      onClose={onClose}
      // The panel covers the whole dialog, so a click on the dialog itself is outside it.
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close() }}
      className="kp-drawer"
    >
      <div className="flex flex-col min-h-full">
        <div className="flex items-center justify-between pl-6 pr-3 py-3" style={{ borderBottom: RULE }}>
          <p className="kp-drift text-xl uppercase tracking-wider truncate">HEY, {getLocalUser()?.nickname}</p>
          <button aria-label="Close menu" onClick={() => dialog.current?.close()} className="flex items-center justify-center shrink-0 cursor-pointer" style={{ width: '44px', height: '44px', color: '#7d93b8' }}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M2 2l14 14M16 2 2 16" /></svg>
          </button>
        </div>
        <button className={ROW} style={{ borderBottom: RULE }} onClick={pick(() => router.push('/group/leaderboard'))}>Global Leaderboard</button>
        {push.label && (
          <button className={ROW} style={{ borderBottom: RULE }} onClick={pick(push.openSettings)}>
            Notifications <span className={`text-lg whitespace-nowrap ${push.label === 'Off' ? 'kp-drift' : 'kp-cyan'}`}>{push.label}</span>
          </button>
        )}
        <button className={`${ROW} mt-auto`} style={{ borderTop: RULE }} onClick={pick(switchUser)}>Switch user</button>
      </div>
    </dialog>
  )
}

// The menu button in the top right corner, level with BackChevron.
export default function AppMenu() {
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(false)
  return (
    <>
      <div className="absolute inset-x-0 top-0 px-6 pointer-events-none">
        <div className="kp-column flex justify-end">
          <button
            aria-label="Menu"
            aria-haspopup="dialog"
            onClick={() => { setOpened(true); setOpen(true) }}
            className="relative z-10 pointer-events-auto flex items-center justify-end cursor-pointer"
            style={{ width: '44px', height: '44px', marginTop: '12px', color: '#7d93b8' }}
          >
            <svg width="22" height="18" viewBox="0 0 22 18" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d="M0 2h22M0 9h22M0 16h22" /></svg>
          </button>
        </div>
      </div>
      {opened && <MenuPanel open={open} onClose={() => setOpen(false)} />}
    </>
  )
}
