import type { CSSProperties, ReactNode } from 'react'
import { Krill } from '@/components/KrillLogo'

// Both wait a moment before showing, so quick loads don't flash them.
export const LoadingText = () => <p className="kp-drift kp-loading tracking-widest uppercase text-center">LOADING...</p>

// For a screen with nothing else on it yet.
export const LoadingKrill = () => (
  <div role="status" className="kp-loading flex flex-col items-center gap-3">
    <div className="kp-bob"><Krill size={56} /></div>
    <p className="kp-drift tracking-widest uppercase">LOADING...</p>
  </div>
)

// A whole screen that's still loading. Pass children to show something else in its place, like a retry button.
export default function Loading({ children, style }: { children?: ReactNode; style?: CSSProperties }) {
  return (
    <main className="min-h-svh w-full flex items-center justify-center p-6" style={style}>
      {children ?? <LoadingKrill />}
    </main>
  )
}
