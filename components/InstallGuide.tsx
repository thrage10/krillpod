'use client'

import type { ReactNode } from 'react'
import Modal from '@/components/Modal'

const LINE = '#1b3050', DIM = '#2a4468', CYAN = '#4de3ff', PINK = '#ff5d8f', FOAM = '#e8f1ff', DRIFT = '#7d93b8'

// One small picture per step. The thing to tap is outlined in pink.
function Vignette({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 120 88" width="120" height="88" aria-hidden="true" style={{ flexShrink: 0, background: '#050a14', boxShadow: `0 0 0 2px ${LINE}`, fontFamily: 'var(--font-vt323), monospace' }}>
      {children}
    </svg>
  )
}

// Safari's toolbar: back, address, then the menu button
const Toolbar = ({ lit }: { lit?: boolean }) => (
  <>
    <circle cx="16" cy="73" r="9" fill="#101d33" />
    <path d="M18 69l-4 4 4 4" fill="none" stroke={DIM} strokeWidth="2" />
    <rect x="30" y="64" width="58" height="18" rx="9" fill="#101d33" />
    <text x="59" y="77" fontSize="12" fill={DRIFT} textAnchor="middle">krillpod</text>
    <circle cx="103" cy="73" r="10" fill="#101d33" stroke={lit ? PINK : 'none'} strokeWidth="2" />
    {[98, 103, 108].map(x => <circle key={x} cx={x} cy="73" r="1.6" fill={lit ? CYAN : DRIFT} />)}
  </>
)

const MenuVignette = () => (
  <Vignette>
    <rect x="12" y="12" width="60" height="6" fill={DIM} />
    <rect x="12" y="25" width="96" height="4" fill={LINE} />
    <rect x="12" y="35" width="80" height="4" fill={LINE} />
    <rect x="12" y="45" width="90" height="4" fill={LINE} />
    <Toolbar lit />
  </Vignette>
)

// The menu open above the toolbar, with Share lit up
const ShareVignette = () => (
  <Vignette>
    <Toolbar />
    <rect x="40" y="6" width="74" height="54" rx="6" fill="#101d33" />
    <rect x="42" y="8" width="70" height="20" rx="4" fill="#16304a" stroke={PINK} strokeWidth="2" />
    <g fill="none" stroke={CYAN} strokeWidth="1.5">
      <path d="M51 16h-2v8h9v-8h-2" />
      <path d="M53.500 20v-8M51 14l2.500-2.500 2.500 2.500" />
    </g>
    <text x="66" y="22" fontSize="12" fill={FOAM}>Share</text>
    {[36, 49].map(y => (
      <g key={y}>
        <rect x="49" y={y - 1} width="8" height="7" fill={DIM} />
        <rect x="66" y={y} width="34" height="5" fill={DIM} />
      </g>
    ))}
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

// The same three lines as the menu button
const MenuIcon = () => (
  <svg role="img" aria-label="the menu" width="16" height="13" viewBox="0 0 22 18" stroke={FOAM} strokeWidth="2.5" style={{ display: 'inline', verticalAlign: '-1px' }}><path d="M0 2h22M0 9h22M0 16h22" /></svg>
)

const STEPS: { picture: ReactNode; title: string; detail?: ReactNode }[] = [
  { picture: <MenuVignette />, title: 'On Safari', detail: 'Tap the three dot menu on bottom right.' },
  { picture: <ShareVignette />, title: 'Tap Share' },
  { picture: <AddVignette />, title: 'Add to Home Screen', detail: 'Expand the list to see it.' },
  { picture: <OpenVignette />, title: 'Open KRILLPOD', detail: <>Tap <MenuIcon />, then Notifications.</> },
]

// iPhones and iPads only allow notifications once the app is on the Home Screen. This
// walks through adding it.
export default function InstallGuide({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Get notified on iPhone" done="GOT IT" onClose={onClose}>
      <ol className="flex flex-col gap-3 mb-6">
        {STEPS.map(({ picture, title, detail }, i) => (
          <li key={title} className="flex items-center gap-4">
            {picture}
            <div className="text-left">
              <p className="text-xl leading-tight uppercase tracking-wider"><span className="kp-pink">{i + 1}.</span> {title}</p>
              {detail && <p className="kp-drift text-lg leading-tight mt-1">{detail}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Modal>
  )
}
