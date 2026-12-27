'use client'

import Modal from '@/components/Modal'
import type { PushChoice } from '@/lib/push-client'

export const PUSH_CHOICES: { value: PushChoice; title: string; detail?: string }[] = [
  { value: 'all', title: 'Every dive', detail: 'Each time a podmate finishes.' },
  { value: 'higher_scores', title: 'Higher scores', detail: 'Only when a podmate beats yours.' },
  { value: 'off', title: 'Off' },
]

// Picks which finished dives this device hears about. A choice saves straight away.
export default function PushSettings({ choice, blocked, busy, failed, onChoose, onClose }: {
  choice: PushChoice; blocked: boolean; busy: boolean; failed: boolean; onChoose: (choice: PushChoice) => void; onClose: () => void
}) {
  return (
    <Modal title="Notifications" done="DONE" onClose={onClose}>
      <div role="radiogroup" aria-label="Notify me" className="flex flex-col gap-3 mb-6">
        {PUSH_CHOICES.map(({ value, title, detail }) => {
          const chosen = value === choice
          return (
            <label
              key={value}
              className="flex items-center gap-4 px-4 py-3 text-left cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-white"
              style={{ background: chosen ? '#16304a' : '#101d33', boxShadow: chosen ? '0 0 0 2px #4de3ff, 0 0 16px #4de3ff40' : '0 0 0 1px #1b3050' }}
            >
              <input type="radio" name="push-choice" className="sr-only" checked={chosen} disabled={busy || blocked} onChange={() => onChoose(value)} />
              <span aria-hidden="true" style={{ width: '16px', height: '16px', flexShrink: 0, padding: '3px', border: `2px solid ${chosen ? '#4de3ff' : '#7d93b8'}` }}>
                {chosen && <span style={{ display: 'block', width: '100%', height: '100%', background: '#4de3ff' }} />}
              </span>
              <span>
                <span className={`block text-xl leading-tight uppercase tracking-wider${chosen ? ' kp-cyan' : ''}`}>{title}</span>
                {detail && <span className="block kp-drift text-lg leading-tight">{detail}</span>}
              </span>
            </label>
          )
        })}
        {blocked && <p className="kp-pink text-lg leading-tight text-center">Notifications are blocked. Allow them in your device settings.</p>}
        {failed && <p role="alert" className="kp-pink tracking-wider text-lg text-center">THAT DIDN&apos;T WORK. TRY AGAIN.</p>}
      </div>
    </Modal>
  )
}
