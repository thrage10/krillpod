'use client'

import { useEffect, useState } from 'react'
import { getGameDate } from '@/lib/game-date'
import { MAX_DAY_SCORE, type ScoreCurve as Curve } from '@/lib/types'

const W = 320
const BASE = 84 // y of the axis
const PEAK = 70 // height of the tallest point
const SMOOTHING = [0.06, 0.24, 0.4, 0.24, 0.06]
const TICKS = [0, 100, 200, 300, 400, 500, 600, 700]

const xOf = (score: number) => (score / MAX_DAY_SCORE) * W

// Neighbour-weighted average, so the buckets read as a curve and not steps.
function smooth(dist: number[]): number[] {
  return dist.map((_, i) => {
    let sum = 0, weight = 0
    SMOOTHING.forEach((w, k) => {
      const v = dist[i + k - 2]
      if (v !== undefined) { sum += v * w; weight += w }
    })
    return sum / weight
  })
}

const LABEL_H = 10

// Stands in until the real curve loads, to work out how much room it will need.
const TYPICAL = Array.from({ length: 28 }, (_, i) => Math.exp(-(((i - 9) / 4) ** 2) / 2))

export type PodScore = { userId: string; nickname: string; total: number; isMe: boolean }

// Where a score landed among everyone who played Krillion that day, with the rest of
// the pod and the pod's average marked on the same curve. Its space is held while it loads, and
// kept if it can't be (e.g. a past day with no snapshot), so the page never jumps.
// `date` picks the day; omitted means today.
export default function ScoreCurve({ score, label, pod, podAverage, date }: {
  score?: number; label?: string; pod: PodScore[]; podAverage: number | null; date?: string
}) {
  const [curve, setCurve] = useState<Curve | null>(null)
  const [failed, setFailed] = useState(false)
  const isToday = !date || date === getGameDate()
  const hasScore = typeof score === 'number'

  useEffect(() => {
    let live = true
    fetch(`/api/score-curve?score=${score ?? 0}${date ? `&date=${date}` : ''}`)
      .then(res => (res.ok ? res.json() : null))
      .catch(() => null)
      .then(data => { if (live) { setCurve(data); setFailed(!data) } })
    return () => { live = false }
  }, [score, date])

  const layout = (dist: number[]) => {
    const heights = smooth(dist)
    const max = Math.max(...heights)
    const points: [number, number][] = [
      [0, BASE],
      ...heights.map((h, i): [number, number] => [((i + 0.5) / heights.length) * W, BASE - (h / max) * PEAK]),
      [W, BASE],
    ]
    // Smooth curve through the points (cubic Hermite, each point's slope taken from its
    // neighbours). Control points sit at thirds, so x is linear along every segment.
    const slope = points.map((_, i) => {
      const a = points[i - 1], b = points[i + 1]
      return a && b ? (b[1] - a[1]) / (b[0] - a[0]) : 0
    })
    const line = points.slice(1).reduce((d, [px, py], i) => {
      const [ax, ay] = points[i]
      const third = (px - ax) / 3
      return `${d} C ${ax + third} ${ay + slope[i] * third}, ${px - third} ${py - slope[i + 1] * third}, ${px} ${py}`
    }, `M 0 ${BASE}`)
    const area = `${line} Z`

    // The same curve evaluated at any x, so dots sit on the line.
    const yAt = (px: number) => {
      const n = Math.max(1, points.findIndex(p => p[0] >= px))
      const [x0, y0] = points[n - 1]
      const [x1, y1] = points[n]
      const t = (px - x0) / (x1 - x0), u = 1 - t, third = (x1 - x0) / 3
      return u ** 3 * y0 + 3 * u * u * t * (y0 + slope[n - 1] * third) + 3 * u * t * t * (y1 - slope[n] * third) + t ** 3 * y1
    }
    const x = hasScore ? xOf(score as number) : 0
    const y = hasScore ? yAt(x) : 0

    // Pod names sit above the curve, each moved up until it clears the line and the
    // names already placed.
    const placed: { left: number; right: number; y: number }[] = []
    const place = (name: string, dotX: number) => {
      const half = name.length * 2.4 + 3
      const textX = Math.min(Math.max(dotX, half), W - half)
      const left = textX - half, right = textX + half
      let textY = Math.min(yAt(left), yAt(dotX), yAt(right)) - 6
      const blocked = () => placed.some(o => left < o.right && right > o.left && Math.abs(textY - o.y) < LABEL_H)
      while (blocked()) textY -= 1
      placed.push({ left, right, y: textY })
      return { name, dotX, dotY: yAt(dotX), textX, textY }
    }
    // The focused player's own label is placed first, so it sits closest to the curve.
    const mine = hasScore ? place(label ?? '', x) : null
    const markers = [...pod].sort((a, b) => a.total - b.total).map(p => ({
      ...p,
      ...place(p.isMe ? 'YOU' : p.nickname.toUpperCase(), xOf(p.total)),
    }))
    // Placed last, so it sits above any names near it.
    const average = podAverage === null ? null : place('POD AVG', xOf(podAverage))
    const top = Math.min(0, ...placed.map(l => l.y - LABEL_H))

    return { line, area, x, y, mine, markers, average, top }
  }

  // The box is sized for the typical curve; a real one that needs more headroom shrinks to fit.
  const reserved = layout(TYPICAL)
  const { line, area, x, y, mine, markers, average, top: needed } = curve ? layout(curve.dist) : reserved
  const top = Math.min(reserved.top, needed)
  const better = Math.round(curve?.betterThan ?? 0)

  return (
    <div style={{ position: 'relative', marginBottom: '24px', fontFamily: 'var(--font-vt323), monospace' }}>
      {failed && <p className="kp-drift kp-appear absolute inset-0 flex items-center justify-center uppercase tracking-wider text-base">No score curve for {isToday ? 'today yet' : 'this day'}</p>}
      <div aria-hidden={!curve} style={{ visibility: curve ? undefined : 'hidden', opacity: curve ? 1 : 0, transition: 'opacity 0.3s' }}>
        <svg viewBox={`0 ${top} ${W} ${104 - top}`} role="img" aria-label={hasScore ? `Better than ${better}% of ${isToday ? "today's" : "that day's"} Krillion players` : `${isToday ? "Today's" : "That day's"} Krillion score distribution`} style={{ display: 'block', width: '100%', aspectRatio: `${W} / ${104 - reserved.top}` }}>
          <defs>
            <linearGradient id="curve-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4de3ff" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#4de3ff" stopOpacity="0.04" />
            </linearGradient>
            <clipPath id="curve-beaten"><rect x="0" y="0" width={x} height="104" /></clipPath>
          </defs>
          {/* Everyone, with the part this score beat filled in brighter */}
          <path d={area} fill="url(#curve-fill)" opacity="0.3" />
          {hasScore && <path d={area} fill="url(#curve-fill)" clipPath="url(#curve-beaten)" />}
          <path d={line} fill="none" stroke="#4de3ff" strokeWidth="1.4" strokeOpacity="0.8" />
          <line x1="0" y1={BASE} x2={W} y2={BASE} stroke="#1b3050" />
          {TICKS.map(s => (
            <text key={s} x={xOf(s)} y="97" fontSize="10" fill="#7d93b8" opacity="0.7"
              textAnchor={s === 0 ? 'start' : s === MAX_DAY_SCORE ? 'end' : 'middle'}>{s}</text>
          ))}
          {average && (
            <g>
              <line x1={average.dotX} y1={average.dotY} x2={average.textX} y2={average.textY + 2} stroke="#ffd166" strokeWidth="0.6" strokeOpacity="0.5" />
              <circle cx={average.dotX} cy={average.dotY} r="2.2" fill="#ffd166" />
              <text x={average.textX} y={average.textY} fontSize="10" fill="#ffd166" textAnchor="middle" stroke="#050a14" strokeWidth="3" paintOrder="stroke">{average.name}</text>
            </g>
          )}
          {/* Lines first, so they pass behind every name */}
          {markers.map(m => (
            <line key={m.userId} x1={m.dotX} y1={m.dotY} x2={m.textX} y2={m.textY + 2} stroke="#e8f1ff" strokeWidth="0.6" strokeOpacity="0.4" />
          ))}
          {markers.map(m => {
            const color = m.isMe ? '#4de3ff' : '#e8f1ff'
            return (
              <g key={m.userId}>
                <circle cx={m.dotX} cy={m.dotY} r="2.2" fill={color} />
                <text x={m.textX} y={m.textY} fontSize="10" fill={color} textAnchor="middle" stroke="#050a14" strokeWidth="3" paintOrder="stroke">{m.name}</text>
              </g>
            )
          })}
          {hasScore && mine && (
            <>
              <line x1={x} y1={y} x2={x} y2={BASE} stroke="#ff5d8f" strokeWidth="1.6" />
              <line x1={x} y1={y} x2={mine.textX} y2={mine.textY + 2} stroke="#ff5d8f" strokeWidth="0.8" strokeOpacity="0.6" />
              <circle cx={x} cy={y} r="3" fill="#ff5d8f" />
              <text x={mine.textX} y={mine.textY} fontSize="11" fill="#ff5d8f" textAnchor="middle" stroke="#050a14" strokeWidth="3" paintOrder="stroke">{label}</text>
            </>
          )}
        </svg>
        {hasScore && (
          <p style={{ color: '#4de3ff', fontSize: '17px', letterSpacing: '0.08em', textTransform: 'uppercase', marginTop: '4px' }}>
            Better than {better}% of {isToday ? 'today' : 'that day'}&apos;s players
          </p>
        )}
      </div>
    </div>
  )
}
