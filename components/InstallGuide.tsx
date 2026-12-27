'use client'

import { useEffect, useRef, type ReactNode } from 'react'

const LINE = '#1b3050', DIM = '#2a4468', CYAN = '#4de3ff', PINK = '#ff5d8f', FOAM = '#e8f1ff', DRIFT = '#7d93b8'

// One small picture per step. The thing to tap is outlined in pink.
function Vignette({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 120 88" width="120" height="88" aria-hidden="true" style={{ flexShrink: 0, background: '#050a14', boxShadow: `0 0 0 2px ${LINE}`, fontFamily: 'var(--font-vt323), monospace' }}>
      {children}
    </svg>
  )
}

// Safari's toolbar, with the Share button lit up
const ShareVignette = () => (
  <Vignette>
    <rect x="12" y="12" width="60" height="6" fill={DIM} />
    <rect x="12" y="24" width="96" height="4" fill={LINE} />
    <rect x="12" y="33" width="80" height="4" fill={LINE} />
    <rect y="50" width="120" height="38" fill="#101d33" />
    <rect x="8" y="60" width="74" height="18" rx="9" fill="#050a14" />
    <text x="45" y="73" fontSize="12" fill={DRIFT} textAnchor="middle">krillpod</text>
    <g fill="none" stroke={CYAN} strokeWidth="2">
      <path d="M97 66h-3v11h14v-11h-3" />
      <path d="M101 72V59M97 63l4-4 4 4" />
    </g>
    <circle cx="101" cy="68" r="15" fill="none" stroke={PINK} strokeWidth="2" />
  </Vignette>
)

// The share sheet, with "Add to Home Screen" lit up
const AddVignette = () => (
  <Vignette>
    <rect x="8" y="10" width="104" height="78" fill="#101d33" />
    {[18, 70].map(y => (
      <g key={y}>
        <rect x="16" y={y} width="52" height="5" fill={DIM} />
        <rect x="96" y={y - 2} width="9" height="9" fill={DIM} />
      </g>
    ))}
    <rect x="8" y="33" width="104" height="26" fill="#16304a" />
    <text x="13" y="50" fontSize="11" fill={FOAM}>Add to Home Screen</text>
    <g fill="none" stroke={CYAN} strokeWidth="1.5">
      <rect x="95" y="40" width="12" height="12" />
      <path d="M101 43v6M98 46h6" />
    </g>
    <rect x="7" y="32" width="106" height="28" fill="none" stroke={PINK} strokeWidth="2" />
  </Vignette>
)

// The Home Screen, with KRILLPOD on it
const OpenVignette = () => (
  <Vignette>
    {[14, 47, 80].flatMap(x => [10, 54].map(y => (
      x === 47 && y === 10 ? null : <rect key={`${x}-${y}`} x={x} y={y} width="26" height="26" rx="6" fill={LINE} />
    )))}
    <clipPath id="install-icon"><rect x="45" y="8" width="30" height="30" rx="7" /></clipPath>
    <image href="/icon-192.png" x="45" y="8" width="30" height="30" clipPath="url(#install-icon)" />
    <rect x="43" y="6" width="34" height="34" rx="9" fill="none" stroke={PINK} strokeWidth="2" />
    <text x="60" y="49" fontSize="9" fill={FOAM} textAnchor="middle">KRILLPOD</text>
  </Vignette>
)

const STEPS = [
  { picture: <ShareVignette />, title: 'Tap Share', detail: "Can't see it? Tap the menu button by the address first." },
  { picture: <AddVignette />, title: 'Tap Add', detail: 'Scroll down to Add to Home Screen, then confirm with Add.' },
  { picture: <OpenVignette />, title: 'Open KRILLPOD', detail: 'Sign in with the same nickname, then tap Notify me again.' },
]

// iPhones and iPads only allow notifications once the app is on the Home Screen. This
// walks through adding it. Mounting it opens it.
export default function InstallGuide({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="install-title"
      onClose={onClose}
      // The panel covers the whole dialog, so a click on the dialog itself is outside it.
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close() }}
      className="backdrop:bg-[#050a14d9]"
      style={{ margin: 'auto', width: 'calc(100% - 32px)', maxWidth: '400px', maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', background: '#0b1526', color: FOAM, border: `2px solid ${CYAN}` }}
    >
      <div className="p-5">
        <h2 id="install-title" className="kp-cyan text-2xl tracking-wider uppercase text-center">Add to Home Screen</h2>
        <p className="kp-drift text-lg leading-tight text-center mb-5">iPhones need this for notifications.</p>
        <ol className="flex flex-col gap-4 mb-6">
          {STEPS.map(({ picture, title, detail }, i) => (
            <li key={title} className="flex items-center gap-4">
              {picture}
              <div className="text-left">
                <p className="text-xl leading-tight uppercase tracking-wider"><span className="kp-pink">{i + 1}.</span> {title}</p>
                <p className="kp-drift text-lg leading-tight mt-1">{detail}</p>
              </div>
            </li>
          ))}
        </ol>
        <button className="kp-btn-pink" onClick={() => dialog.current?.close()}>GOT IT</button>
      </div>
    </dialog>
  )
}
