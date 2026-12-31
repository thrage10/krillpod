'use client'

/**
 * The pod-name heading on the recap screen. When you belong to more than one
 * group it grows a small down-chevron (MOBILE ONLY) that opens a dropdown of your
 * other pods, so you can jump straight to one without going back home. In a single
 * group — or on desktop — it's just the heading, with no change in behaviour.
 */

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'

export type MyGroup = { name: string; inviteCode: string }

const POD_NAME = { color: '#ff5d8f', textShadow: '0 0 20px #ff5d8f4d', overflowWrap: 'anywhere' } as const

export default function GroupSwitcher({ name, groups, currentCode }: { name: string; groups: MyGroup[]; currentCode: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const others = groups.filter(g => g.inviteCode !== currentCode)
  const canSwitch = groups.length > 1 && others.length > 0

  // Close on Escape, so it never gets stranded open.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  const heading = <h1 className="text-[44px] leading-tight tracking-wider uppercase" style={POD_NAME}>{name}</h1>

  // One pod: identical to before, no switcher at all.
  if (!canSwitch) return heading

  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        {heading}
        {/* Mobile only — desktop keeps the plain heading. */}
        <button
          type="button"
          aria-label="Switch pod"
          aria-expanded={open}
          onClick={() => setOpen(o => !o)}
          className="sm:hidden shrink-0"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: '30px', height: '30px',
            background: '#101d33', border: 'none', borderRadius: '2px',
            boxShadow: open ? '0 0 0 1px #4de3ff, 0 0 14px #4de3ff40' : '0 0 0 1px #4de3ff40',
            color: '#4de3ff', cursor: 'pointer',
          }}
        >
          <svg
            width="14" height="9" viewBox="0 0 14 9" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"
            style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }}
          >
            <path d="M1 1.5 7 7.5l6-6" />
          </svg>
        </button>
      </div>

      {open && (
        <>
          {/* Tap anywhere else to dismiss. */}
          <div className="sm:hidden" style={{ position: 'fixed', inset: 0, zIndex: 30 }} onClick={() => setOpen(false)} />
          <div
            className="sm:hidden kp-appear"
            style={{
              position: 'absolute', top: '100%', left: 0, marginTop: '10px', zIndex: 40,
              minWidth: '220px', maxWidth: 'calc(100vw - 48px)',
              background: '#0a1426', boxShadow: '0 0 0 1px #1b3050, 0 12px 34px #00000099',
              padding: '6px',
            }}
          >
            <p className="kp-drift uppercase tracking-widest" style={{ fontSize: '11px', padding: '7px 10px 8px' }}>SWITCH POD</p>
            <div className="flex flex-col gap-1">
              {others.map(g => (
                <button
                  key={g.inviteCode}
                  onClick={() => { setOpen(false); router.push(`/group/${g.inviteCode}`) }}
                  className="text-left uppercase tracking-wider"
                  style={{
                    fontFamily: 'var(--font-vt323), monospace', fontSize: '18px', lineHeight: 1.2,
                    color: '#4de3ff', background: '#101d33', boxShadow: '0 0 0 1px #1b3050',
                    padding: '11px 12px', cursor: 'pointer', overflowWrap: 'anywhere',
                  }}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
