'use client'

import { useEffect, useRef, type ReactNode } from 'react'

// A centred panel over the page. Mounting it opens it; the button, Escape or a tap
// outside closes it.
export default function Modal({ title, done, onClose, children }: {
  title: string; done: string; onClose: () => void; children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      // The panel covers the whole dialog, so a click on the dialog itself is outside it.
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close() }}
      className="backdrop:bg-[#050a14d9]"
      style={{ margin: 'auto', width: 'calc(100% - 32px)', maxWidth: '400px', maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', background: '#0b1526', color: '#e8f1ff', border: '2px solid #4de3ff' }}
    >
      <div className="p-5">
        <h2 className="kp-cyan text-2xl tracking-wider uppercase text-center mb-5">{title}</h2>
        {children}
        <button className="kp-btn-pink" onClick={() => dialog.current?.close()}>{done}</button>
      </div>
    </dialog>
  )
}
