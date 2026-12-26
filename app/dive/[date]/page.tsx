'use client'

/**
 * Dive screen — playing one day's Krillion.
 * Route: /dive/[date]
 * Runs the rounds, countdown timer and live scoring. When the dive is over it hands
 * off to the player's group, or shows the recap here if they aren't in one.
 */

import { Suspense } from 'react'
import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser } from '@/lib/identity'
import { getGameDate } from '@/lib/game-date'
import { TIER_COLORS, TIER_LABELS, TIER_POINTS } from '@/lib/types'
import { bestGroupCode, fetchPodIds } from '@/lib/pod'
import { fetchDay, type Day } from '@/lib/day'
import BackChevron from '@/components/BackChevron'
import DayRecap from '@/components/DayRecap'
import TierBadge from '@/components/TierBadge'

const ROUND_SECONDS = 28

// Per-user, per-day record of when the current round's timer started, kept in
// localStorage so a page refresh RESUMES the dive and keeps the timer running
// (the player loses only the few seconds the refresh took) instead of restarting
// the round or being bounced out.
function roundStartKey(date: string, userId: string) {
  return `krillpod_round_${date}_${userId}`
}
function saveRoundStart(date: string, userId: string, round: number, startedAt: string) {
  try { localStorage.setItem(roundStartKey(date, userId), JSON.stringify({ round, startedAt })) } catch {}
}
function loadRoundStart(date: string, userId: string): { round: number; startedAt: string } | null {
  try {
    const raw = localStorage.getItem(roundStartKey(date, userId))
    const p = raw ? JSON.parse(raw) : null
    return p && typeof p.round === 'number' && typeof p.startedAt === 'string' ? p : null
  } catch { return null }
}

type DiveSub = { round: number; matched_answer: string | null; raw_answer: string | null; score: number | null }

// One player's answers for one day.
async function fetchDiveSubs(supabase: ReturnType<typeof createClient>, date: string, userId: string): Promise<DiveSub[]> {
  const { data, error } = await supabase
    .from('submissions')
    .select('round, matched_answer, raw_answer, score')
    .eq('prompt_date', date)
    .eq('user_id', userId)
  if (error) throw error
  return data
}

type RoundResult = { matched: boolean; matchedAnswer: string | null; score: number | null; exact: boolean | null }
type MemberDepthMarker = { nickname: string; depth: number; color: string; isMe: boolean }

const TIER_FLAVOR: Record<number, string> = {
  10: 'Very common. Lots of players named this.',
  30: 'A solid answer. Well done.',
  60: 'Genuinely uncommon. Nice pull.',
  85: 'Deep water. Few go this far.',
  100: 'The abyss. Almost no one survives here.',
}


function SonarTimer({ secondsLeft, total }: { secondsLeft: number; total: number }) {
  const r = 19
  const circ = 2 * Math.PI * r
  const dash = Math.max(0, secondsLeft / total) * circ
  const urgent = secondsLeft <= 5
  return (
    <div style={{ position: 'relative', width: '50px', height: '50px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }} width="50" height="50">
        <circle cx="25" cy="25" r={r} fill="none" stroke="#1b3050" strokeWidth="3" />
        <circle
          cx="25" cy="25" r={r} fill="none"
          stroke={urgent ? '#ff5d8f' : '#4de3ff'}
          strokeWidth="3"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="butt"
          style={{
            transition: 'stroke-dasharray 0.25s linear, stroke 0.3s',
            filter: urgent ? 'drop-shadow(0 0 5px #ff5d8f)' : 'drop-shadow(0 0 5px #4de3ff)',
          }}
        />
      </svg>
      <span style={{
        fontSize: '19px',
        fontFamily: 'var(--font-vt323), monospace',
        color: urgent ? '#ff5d8f' : '#4de3ff',
        textShadow: urgent ? '0 0 10px #ff5d8f80' : '0 0 10px #4de3ff80',
      }}>
        {secondsLeft}
      </span>
    </div>
  )
}

function RoundDots({ total, current }: { total: number; current: number }) {
  return (
    <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
      {Array.from({ length: total }, (_, i) => (
        <div
          key={i}
          style={{
            width: i < current ? '10px' : '8px',
            height: i < current ? '10px' : '8px',
            background: i < current ? '#4de3ff' : '#1b3050',
            boxShadow: i < current ? '0 0 6px #4de3ff80' : 'none',
            transition: 'all 0.2s',
          }}
        />
      ))}
    </div>
  )
}

function DepthRuler({ depthM, maxDepthM, memberDepths }: { depthM: number; maxDepthM: number; memberDepths?: MemberDepthMarker[] }) {
  const H = 200
  const clamp = (d: number) => Math.min(H - 8, Math.max(8, (Math.min(d, maxDepthM) / maxDepthM) * H))
  const others = memberDepths?.filter(m => !m.isMe) ?? []

  type RulerMarker = { key: string; y: number; color: string; label: string; isMe: boolean; labelY: number }
  const allMarkers: Omit<RulerMarker, 'labelY'>[] = []
  if (depthM > 0) {
    allMarkers.push({ key: 'me', y: maxDepthM > 0 ? clamp(depthM) : 8, color: '#ff5d8f', label: 'YOU', isMe: true })
  }
  others.forEach((m, i) => {
    allMarkers.push({ key: `o${i}`, y: maxDepthM > 0 ? clamp(m.depth) : 8, color: m.color, label: m.nickname.slice(0, 6).toUpperCase(), isMe: false })
  })

  const sorted = [...allMarkers].sort((a, b) => a.y - b.y)
  const MIN_GAP = 13
  const labelYArr = sorted.map(m => m.y)
  for (let i = 1; i < labelYArr.length; i++) {
    if (labelYArr[i] - labelYArr[i - 1] < MIN_GAP) labelYArr[i] = labelYArr[i - 1] + MIN_GAP
  }
  for (let i = labelYArr.length - 1; i >= 0; i--) labelYArr[i] = Math.min(labelYArr[i], H - 2)
  const markers: RulerMarker[] = sorted.map((m, i) => ({ ...m, labelY: labelYArr[i] }))

  return (
    <div style={{ width: '82px', flexShrink: 0, paddingTop: '2px' }}>
      <svg width="82" height={H + 14} style={{ overflow: 'visible' }}>
        <line x1="10" y1="0" x2="10" y2={H} stroke="#1b3050" strokeWidth="1" />
        <line x1="6" y1="0" x2="14" y2="0" stroke="#1b3050" strokeWidth="1" />
        <text x="16" y="8" fill="#7d93b870" fontSize="9" fontFamily="monospace">0m</text>
        <line x1="6" y1={H} x2="14" y2={H} stroke="#1b3050" strokeWidth="1" />
        <text x="16" y={H + 5} fill="#7d93b870" fontSize="9" fontFamily="monospace">-{maxDepthM}m</text>
        {markers.map(m => (
          <g key={m.key}>
            {m.isMe && (
              <line x1="2" y1={m.y} x2="18" y2={m.y} stroke="#ff5d8f30" strokeWidth="1" strokeDasharray="2 2" />
            )}
            <circle cx="10" cy={m.y} r={m.isMe ? 4 : 3} fill={m.color} style={{ filter: `drop-shadow(0 0 ${m.isMe ? 5 : 3}px ${m.color})` }} />
            {Math.abs(m.labelY - m.y) > 3 && (
              <line x1="12" y1={m.y} x2="15" y2={m.labelY} stroke={m.color} strokeWidth="0.5" opacity="0.45" />
            )}
            <text x="16" y={Math.min(H + 4, Math.max(m.labelY + 4, 12))} fill={m.color} fontSize={m.isMe ? 10 : 9} fontFamily="monospace" letterSpacing="0.06em">
              {m.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

// ── OCEAN DESCENT ANIMATION ──────────────────────────────────────────────────────────────

type OceanObjSpec = { type: string; x: number; delay: number; speed: number; color: string; px: number }

const OCEAN_ICONS: Record<string, string[]> = {
  fish_r: ['......##','...#####','########','#.######','########','...#####','......##','........'],
  fish_l: ['##......','#####...','########','######.#','########','#####...','##......','........'],
  jelly:  ['.######.','########','#.####.#','.######.','..####..','..#..#..','...##...','........'],
  snail:  ['..####..','.######.','.#.##.#.','########','.######.','........','........','........'],
  coral:  ['#.#.#.#.','#.#.#.#.','.#.#.#..','..###...','...#....','...#....','..###...','########'],
  star:   ['...#....','..###...','#######.','..###...','...#....','........','........','........'],
}

const OCEAN_OBJECTS: OceanObjSpec[] = [
  { type: 'fish_r', x: 8,  delay: -300,  speed: 1.0,  color: '#4de3ff', px: 3   },
  { type: 'fish_l', x: 72, delay: -500,  speed: 0.9,  color: '#ff5d8f', px: 2.5 },
  { type: 'jelly',  x: 25, delay: -700,  speed: 1.2,  color: '#b06aff', px: 2   },
  { type: 'snail',  x: 82, delay: -900,  speed: 0.75, color: '#4a7c59', px: 2.5 },
  { type: 'coral',  x: 12, delay: -600,  speed: 0.9,  color: '#ff4444', px: 2.5 },
  { type: 'fish_r', x: 65, delay: -1200, speed: 1.1,  color: '#4a7c59', px: 2   },
  { type: 'bubble', x: 35, delay: -200,  speed: 2.0,  color: '#4de3ff', px: 1.5 },
  { type: 'kelp',   x: 4,  delay: -1100, speed: 0.8,  color: '#4a7c59', px: 1   },
  { type: 'fish_l', x: 88, delay: -400,  speed: 1.3,  color: '#4de3ff', px: 2   },
  { type: 'star',   x: 55, delay: -1500, speed: 0.95, color: '#ff4444', px: 2.5 },
  { type: 'bubble', x: 60, delay: -1000, speed: 1.8,  color: '#7d93b8', px: 1   },
  { type: 'coral',  x: 78, delay: -800,  speed: 1.05, color: '#b06aff', px: 2   },
  { type: 'kelp',   x: 92, delay: -1300, speed: 0.85, color: '#4a7c59', px: 1   },
  { type: 'jelly',  x: 20, delay: -1600, speed: 1.1,  color: '#4de3ff', px: 1.5 },
  { type: 'fish_r', x: 44, delay: -2000, speed: 1.2,  color: '#4de3ff', px: 2   },
  { type: 'snail',  x: 15, delay: -1800, speed: 0.7,  color: '#ff5d8f', px: 2   },
  { type: 'bubble', x: 48, delay: -800,  speed: 2.5,  color: '#4de3ff', px: 0.8 },
  { type: 'fish_l', x: 32, delay: -2400, speed: 0.85, color: '#4a7c59', px: 2.5 },
]

function OceanPixelSprite({ type, color, px }: { type: string; color: string; px: number }) {
  const grid = OCEAN_ICONS[type]
  if (!grid) return null
  const P = Math.max(1, Math.round(px))
  const dim = 8 * P
  return (
    <svg width={dim} height={dim} viewBox={`0 0 ${dim} ${dim}`} style={{ imageRendering: 'pixelated', display: 'block' }}>
      {grid.map((row, y) =>
        row.split('').map((cell, x) =>
          cell === '#' ? <rect key={`${x}-${y}`} x={x * P} y={y * P} width={P} height={P} fill={color} /> : null
        )
      )}
    </svg>
  )
}

function DescentScreen({ fromDepth, toDepth, tierColor, tierScore, onComplete }: {
  fromDepth: number; toDepth: number; tierColor: string; tierScore: number; onComplete: () => void
}) {
  const depthSunk = toDepth - fromDepth
  const baseDuration = Math.max(1800, 1200 + depthSunk * 3)
  const [displayDepth, setDisplayDepth] = useState(fromDepth)

  useEffect(() => {
    const startTime = performance.now()
    let rafId: number
    function step() {
      const t = Math.min(1, (performance.now() - startTime) / (baseDuration - 200))
      setDisplayDepth(Math.round(fromDepth + depthSunk * (1 - Math.pow(1 - t, 2))))
      if (t < 1) rafId = requestAnimationFrame(step)
    }
    rafId = requestAnimationFrame(step)
    const timer = setTimeout(onComplete, baseDuration)
    return () => { cancelAnimationFrame(rafId); clearTimeout(timer) }
  }, [])

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, overflow: 'hidden', background: 'linear-gradient(to bottom, #071526 0%, #040810 100%)' }}>
      <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(0deg, rgba(0,0,0,0.18) 0px, rgba(0,0,0,0.18) 1px, transparent 1px, transparent 3px)', pointerEvents: 'none', zIndex: 1 }} />
      {OCEAN_OBJECTS.map((obj, i) => (
        <div key={i} style={{ position: 'absolute', left: `${obj.x}%`, bottom: 0, zIndex: 2, willChange: 'transform', animation: `kp-descent-scroll ${baseDuration * obj.speed}ms linear ${obj.delay}ms both` }}>
          {obj.type === 'bubble' ? (
            <svg width={Math.max(6, Math.round(obj.px * 8))} height={Math.max(6, Math.round(obj.px * 8))} viewBox="0 0 12 12">
              <circle cx="6" cy="6" r="5" fill="none" stroke="#4de3ff" strokeWidth="1.5" opacity="0.4" />
              <circle cx="4" cy="4" r="1.5" fill="white" opacity="0.25" />
            </svg>
          ) : obj.type === 'kelp' ? (
            <svg width="12" height="90" viewBox="0 0 12 90">
              <path d="M6 90 Q10 72 6 58 Q2 44 6 30 Q10 16 6 2" stroke={obj.color} strokeWidth="2.5" fill="none" strokeLinecap="round" />
              <ellipse cx="9" cy="18" rx="4" ry="8" fill={obj.color} opacity="0.75" transform="rotate(20 9 18)" />
              <ellipse cx="3" cy="42" rx="4" ry="8" fill={obj.color} opacity="0.75" transform="rotate(-20 3 42)" />
              <ellipse cx="9" cy="66" rx="4" ry="8" fill={obj.color} opacity="0.75" transform="rotate(20 9 66)" />
            </svg>
          ) : (
            <OceanPixelSprite type={obj.type} color={obj.color} px={obj.px} />
          )}
        </div>
      ))}
      {[0, 0.4, 0.8, 1.2, 1.7, 2.1].map((d, i) => (
        <div key={i} style={{ position: 'absolute', left: `${44 + i * 2.5}%`, top: '45%', zIndex: 5, animation: `kp-bubble-rise 1.6s ease-in ${d}s infinite` }}>
          <svg width={6 + (i % 3) * 3} height={6 + (i % 3) * 3} viewBox="0 0 10 10">
            <circle cx="5" cy="5" r="4" fill="none" stroke="#4de3ff" strokeWidth="1" opacity="0.35" />
          </svg>
        </div>
      ))}
      <div style={{ position: 'absolute', left: '50%', top: '50%', zIndex: 6, animation: 'kp-sink-bob 1.8s ease-in-out infinite' }}>
        {tierScore > 0 && <TierBadge score={tierScore} size={3} iconOnly />}
      </div>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, textAlign: 'center', padding: '24px 0 0', pointerEvents: 'none' }}>
        <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '13px', color: '#7d93b8', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: '2px' }}>DEPTH</div>
        <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '58px', color: '#4de3ff', textShadow: '0 0 24px #4de3ff80', lineHeight: 1 }}>{displayDepth.toLocaleString()}m</div>
        <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '16px', color: tierColor, textShadow: `0 0 12px ${tierColor}80`, letterSpacing: '0.12em', textTransform: 'uppercase', marginTop: '8px', opacity: 0.85 }}>DESCENDING...</div>
      </div>
    </div>
  )
}



function DiveScreen() {
  const { date } = useParams<{ date: string }>()
  const router = useRouter()
  const user = getLocalUser()
  // The day's prompts in round order; null until loaded.
  const [promptIds, setPromptIds] = useState<string[] | null>(null)
  const [promptTexts, setPromptTexts] = useState<Record<string, string>>({})
  const [answer, setAnswer] = useState('')
  const [roundResult, setRoundResult] = useState<RoundResult | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(ROUND_SECONDS)
  const [localRound, setLocalRound] = useState(1)
  const [myTotalScore, setMyTotalScore] = useState(0)
  const [isGameComplete, setIsGameComplete] = useState(false)
  const [soloDay, setSoloDay] = useState<Day | null>(null)
  const [expired, setExpired] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [roundLeaderboard, setRoundLeaderboard] = useState<{ nickname: string; answer: string; score: number | null }[]>([])
  const [noMatchText, setNoMatchText] = useState<string | null>(null)
  const [fuzzyPending, setFuzzyPending] = useState<{ matchedAnswer: string; score: number | null; data: any } | null>(null)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [justEnteredRound, setJustEnteredRound] = useState(false)
  const [descentPhase, setDescentPhase] = useState<'idle' | 'animating' | 'done'>('idle')
  const [descentFromDepth, setDescentFromDepth] = useState(0)
  const [memberDepths, setMemberDepths] = useState<MemberDepthMarker[]>([])

  const answerRef = useRef('')
  const submittingRef = useRef(false)
  const roundResultRef = useRef<RoundResult | null>(null)
  const localRoundRef = useRef(1)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const isGameCompleteRef = useRef(false)
  const totalRoundsRef = useRef(7)
  const podIdsRef = useRef<string[]>([])

  const loadRoundLeaderboard = useCallback(async (roundNum: number) => {
    const supabase = createClient()
    const { data } = await supabase
      .from('submissions')
      .select('user_id, raw_answer, matched_answer, score, users(nickname)')
      .eq('prompt_date', date)
      .in('user_id', podIdsRef.current)
      .eq('round', roundNum)

    if (!data) return

    const entries = (data as any[])
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .map((s) => ({
        nickname: s.users?.nickname ?? '?',
        answer: s.matched_answer ?? s.raw_answer ?? '—',
        score: s.score as number | null,
      }))

    setRoundLeaderboard(entries)

    // Load cumulative depths for depth ruler member markers
    const { data: cumSubs } = await supabase
      .from('submissions')
      .select('user_id, score, users(nickname)')
      .eq('prompt_date', date)
      .in('user_id', podIdsRef.current)
      .lte('round', roundNum)

    if (cumSubs) {
      const totals: Record<string, { nickname: string; total: number }> = {}
      ;(cumSubs as any[]).forEach((s: any) => {
        const uid = s.user_id
        if (!totals[uid]) totals[uid] = { nickname: s.users?.nickname ?? '?', total: 0 }
        totals[uid].total += (s.score ?? 0)
      })
      const DEPTH_COLORS = ['#4de3ff', '#4a7c59', '#b06aff', '#7ec8e3', '#5cb8b2', '#3cb371']
      let colorIdx = 0
      const depths: MemberDepthMarker[] = Object.entries(totals).map(([uid, { nickname, total }]) => {
        const isMe = uid === user?.id
        const color = isMe ? '#ff5d8f' : DEPTH_COLORS[colorIdx++ % DEPTH_COLORS.length]
        return { nickname, depth: total * 10, color, isMe }
      })
      setMemberDepths(depths)
    }
  }, [date, user?.id])

  const startTimer = useCallback((roundStartedAt: string) => {
    if (timerRef.current) clearInterval(timerRef.current)

    function tick() {
      const elapsed = (Date.now() - new Date(roundStartedAt).getTime()) / 1000
      const remaining = Math.max(0, Math.ceil(ROUND_SECONDS - elapsed))
      setSecondsLeft(remaining)

      if (remaining === 0) {
        clearInterval(timerRef.current!)
        if (!roundResultRef.current && !submittingRef.current) {
          autoSubmit()
        }
      }
    }

    timerRef.current = setInterval(tick, 250)
    tick()
  }, [])

  // Force-expire an in-progress dive whose game day has rolled over (05:00 UTC).
  // Stops the timer, deletes this player's partial answers (no score logged),
  // and shows the "yesterday's Krillion expired" screen.
  const expireDive = useCallback(() => {
    if (expired) return
    if (timerRef.current) clearInterval(timerRef.current)
    submittingRef.current = true // block any in-flight submit from recording
    setExpired(true)
    if (user) {
      fetch('/api/dive/expire', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ date, userId: user.id }),
      }).catch(() => {})
    }
  }, [expired, date, user])

  // While mid-dive, watch for the game day rolling over (05:00 UTC). When the
  // dive's date is no longer the current game date, expire it. Finished
  // dives are exempt.
  useEffect(() => {
    if (!promptIds || expired) return
    const check = () => {
      if (!isGameCompleteRef.current && date !== getGameDate()) expireDive()
    }
    check()
    const id = setInterval(check, 20000)
    return () => clearInterval(id)
  }, [date, promptIds, expired, expireDive])

  const autoSubmit = useCallback(async () => {
    // The timer expired: this is the round's FINAL submission. We send final:true
    // so the server records a row even on no answer / no match — so every round the
    // player reached is counted (fixes the "played but one round timed out" case).
    if (timerRef.current) clearInterval(timerRef.current)
    submittingRef.current = true
    setSubmitting(true)
    const currentAnswer = answerRef.current.trim()

    try {
      const res = await fetch('/api/dive/submit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          date,
          userId: user!.id,
          answer: currentAnswer,
          round: localRoundRef.current,
          timeMsElapsed: ROUND_SECONDS * 1000,
          final: true,
        }),
      })
      const data = await res.json()
      if (data.expired) { expireDive(); return }
      roundResultRef.current = data
      setRoundResult(data)
      if (data.matched) {
        const prevDepth = myTotalScore * 10
        setDescentFromDepth(prevDepth)
        setMyTotalScore((prev) => prev + (TIER_POINTS[data.score ?? 0] ?? 0))
        setDescentPhase('animating')
      } else {
        setDescentPhase('done')
      }
    } catch {
      // Network failure — still end the round so the player isn't stuck.
      const noAnswer: RoundResult = { matched: false, matchedAnswer: null, score: null, exact: null }
      roundResultRef.current = noAnswer
      setRoundResult(noAnswer)
      setDescentPhase('done')
    } finally {
      setSubmitting(false)
      submittingRef.current = false
      loadRoundLeaderboard(localRoundRef.current)
    }
  }, [date, user, loadRoundLeaderboard, myTotalScore, expireDive])

  // The dive is over once the last round is scored and its descent has played
  useEffect(() => {
    if (!roundResult) return
    if (localRound < totalRoundsRef.current) return
    if (isGameCompleteRef.current) return
    if (descentPhase === 'animating') return
    isGameCompleteRef.current = true
    setIsGameComplete(true)
  }, [roundResult, localRound, descentPhase])

  // A finished dive is shown in the context of the player's group.
  useEffect(() => {
    const userId = getLocalUser()?.id
    if (!isGameComplete || !userId) return
    let cancelled = false
    async function handOff(id: string) {
      const supabase = createClient()
      const code = await bestGroupCode(supabase, id).catch(() => null)
      if (cancelled) return
      if (code) {
        // Full navigation, so the group page loads with this dive's scores
        window.location.replace(`/group/${code}${date === getGameDate() ? '' : `?date=${date}`}`)
        return
      }
      const day = await fetchDay(supabase, date, [id]).catch(() => null)
      if (cancelled) return
      if (day) setSoloDay(day)
      else setLoadFailed(true)
    }
    handOff(userId)
    return () => { cancelled = true }
  }, [isGameComplete, date])

  useEffect(() => {
    // Read the user straight from localStorage here. This effect only runs on the
    // client, so this is always populated for a logged-in player — unlike the
    // render-closure `user`, which is null during the server/first render. Relying
    // on that stale value is what could bounce a refreshing player to `/` (and on
    // to the group page, looking "as if the dive was done").
    const localUser = getLocalUser()
    if (!localUser) { router.push('/'); return }

    const supabase = createClient()
    let channel: ReturnType<typeof supabase.channel> | null = null
    let cancelled = false

    async function setup() {
      const loadPrompts = async () => (await supabase
        .from('prompts')
        .select('id, prompt_text')
        .eq('prompt_date', date)
        .order('krillion_prompt_id')).data
      let prompts = await loadPrompts()
      if (!prompts && !cancelled) {
        // One retry before giving up, so a hiccup on refresh never kicks out a
        // mid-dive player.
        await new Promise((res) => setTimeout(res, 400))
        prompts = await loadPrompts()
      }
      if (cancelled) return
      if (!prompts?.length) { router.push('/group'); return }
      const ids = prompts.map(p => p.id as string)
      totalRoundsRef.current = ids.length
      setPromptTexts(Object.fromEntries(prompts.map(p => [p.id, p.prompt_text])))

      // If the pod can't be loaded the player can still dive alone.
      const podIds = await fetchPodIds(supabase, localUser!.id).catch(() => [localUser!.id])
      if (cancelled) return
      podIdsRef.current = podIds

      // Pick up at the first unanswered round. A past day can't be played, only
      // recapped. (The "TIME'S UP" expiry only happens live, when the clock crosses
      // 05:00 UTC mid-dive.)
      const subs = await fetchDiveSubs(supabase, date, localUser!.id).catch(() => null)
      if (cancelled) return
      if (!subs) { setLoadFailed(true); return }
      setMyTotalScore(subs.reduce((sum, s) => sum + (s.score ?? 0), 0))
      const complete = subs.length >= ids.length || date !== getGameDate()
      if (!complete) {
        const answered = new Set(subs.map(s => s.round))
        const startRound = ids.findIndex((_, i) => !answered.has(i + 1)) + 1
        localRoundRef.current = startRound
        setLocalRound(startRound)
        // Resume this round's timer across a refresh: the clock keeps running, so a
        // refresh costs only the time it took. Otherwise the round starts now.
        const saved = loadRoundStart(date, localUser!.id)
        const startedAt = saved?.round === startRound ? saved.startedAt : new Date().toISOString()
        saveRoundStart(date, localUser!.id, startRound, startedAt)
        startTimer(startedAt)
      }
      if (complete) {
        isGameCompleteRef.current = true
        setIsGameComplete(true)
      }
      setPromptIds(ids)

      if (complete) return

      // Podmates' answers show up live between rounds.
      channel = supabase
        .channel(`dive:${date}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'submissions', filter: `prompt_date=eq.${date}` }, (payload) => {
          const sub = payload.new as { user_id: string; round: number }
          if (!podIdsRef.current.includes(sub.user_id)) return
          if (roundResultRef.current && sub.round === localRoundRef.current) loadRoundLeaderboard(localRoundRef.current)
        })
        .subscribe()
    }

    setup()

    return () => {
      cancelled = true
      channel?.unsubscribe()
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [date, router, startTimer, loadRoundLeaderboard])

  async function handleSubmit() {
    if (!answerRef.current.trim() || submittingRef.current || roundResultRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    setNoMatchText(null)

    const res = await fetch('/api/dive/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        date,
        userId: user!.id,
        answer: answerRef.current.trim(),
        round: localRoundRef.current,
        timeMsElapsed: (ROUND_SECONDS - secondsLeft) * 1000,
      }),
    })
    const data = await res.json()

    if (data.expired) {
      submittingRef.current = false
      setSubmitting(false)
      expireDive()
      return
    }

    if (data.matched) {
      // Accepted by Krillion — lock in immediately
      if (timerRef.current) clearInterval(timerRef.current)
      const prevDepth = myTotalScore * 10
      roundResultRef.current = data
      setRoundResult(data)
      setMyTotalScore((prev) => prev + (data.score ?? 0))
      setDescentFromDepth(prevDepth)
      setDescentPhase('animating')
      loadRoundLeaderboard(localRoundRef.current)
    } else if (data.correction) {
      // Krillion recognised a fuzzy correction — ask user to confirm
      setFuzzyPending({ matchedAnswer: data.correction, score: null, data })
    } else {
      // No match — show inline error, keep timer running so they can retry
      setNoMatchText(answerRef.current.trim())
      setAnswer('')
      answerRef.current = ''
    }

    setSubmitting(false)
    submittingRef.current = false
  }

  function handleNext() {
    setIsTransitioning(true)
    setTimeout(() => {
      const next = localRound + 1
      localRoundRef.current = next
      setLocalRound(next)
      roundResultRef.current = null
      setRoundResult(null)
      setRoundLeaderboard([])
      setNoMatchText(null)
      setFuzzyPending(null)
      setAnswer('')
      setDescentPhase('idle')
      setDescentFromDepth(0)
      setMemberDepths([])
      answerRef.current = ''
      submittingRef.current = false
      setSubmitting(false)
      const now = new Date().toISOString()
      // Persist this round's start so a refresh mid-round resumes the running timer.
      const lu = getLocalUser()
      if (lu) saveRoundStart(date, lu.id, next, now)
      startTimer(now)
      setIsTransitioning(false)
      setJustEnteredRound(true)
      setTimeout(() => { setJustEnteredRound(false); inputRef.current?.focus() }, 350)
    }, 350)
  }

  const totalRounds = promptIds?.length ?? 7
  const currentPromptId = promptIds?.[localRound - 1] ?? null
  const currentPromptText = currentPromptId ? (promptTexts[currentPromptId] ?? '') : ''
  const isLastRound = localRound >= totalRounds

  if (!promptIds || (isGameComplete && !soloDay)) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        {loadFailed
          ? <button className="kp-btn-cyan" style={{ width: 'auto' }} onClick={() => window.location.reload()}>COULDN&apos;T LOAD YOUR DIVE — RETRY</button>
          : <p className="kp-drift tracking-widest uppercase">LOADING...</p>}
      </main>
    )
  }

  // ── EXPIRED (game day rolled over mid-dive) ─────────────────────────────────
  if (expired) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto">
        <h1 className="kp-pink text-5xl tracking-widest uppercase mb-4" style={{ textShadow: '0 0 20px #ff5d8f4d' }}>
          TIME&apos;S UP!
        </h1>
        <p className="kp-drift uppercase tracking-wider text-lg mb-8" style={{ lineHeight: 1.5 }}>
          Yesterday&apos;s Krillion expired.<br />Check back soon for your next dive.
        </p>
        <button className="kp-btn-cyan" onClick={() => router.push('/')}>
          ▲ BACK TO SURFACE ▲
        </button>
      </main>
    )
  }

  // ── RECAP ──────────────────────────────────────────────────────────────────
  if (soloDay) {
    return (
      <main className="min-h-screen p-6">
        <div className="max-w-md mx-auto">
          <BackChevron label="Home" onClick={() => router.push('/group')} />
          <h1 className="kp-pink text-4xl tracking-widest uppercase mb-1" style={{ textShadow: '0 0 20px #ff5d8f4d' }}>DIVE COMPLETE</h1>
        </div>
        <DayRecap day={soloDay} isToday={date === getGameDate()} myUserId={user?.id} selectedId={user?.id} />
      </main>
    )
  }

  // ── ACTIVE GAME ────────────────────────────────────────────────────────────
  const alreadySubmitted = !!roundResult
  const roundScore = alreadySubmitted && roundResult.matched ? (roundResult.score ?? 0) : 0
  const tierPts = TIER_POINTS[roundScore] ?? roundScore
  const tierLabel = (TIER_LABELS[roundScore] ?? '').toUpperCase()
  const tierColor = TIER_COLORS[tierPts] ?? '#7d93b8'
  const tierFlavor = TIER_FLAVOR[tierPts] ?? ''
  const currentDepthM = myTotalScore * 10

  return (
    <main
      className={`flex flex-col max-w-md mx-auto${isTransitioning ? ' kp-dive-out' : justEnteredRound ? ' kp-dive-in' : ''}`}
      style={{ padding: 0, minHeight: '100dvh', position: 'relative' }}
    >
      {/* Ocean gradient background */}
      <div style={{
        position: 'fixed', inset: 0,
        background: 'linear-gradient(to bottom, #0a1f3c 0%, #060e1f 55%, #050a14 100%)',
        zIndex: 0, pointerEvents: 'none',
      }} />

      {/* HUD: DEPTH | dots + label | SCORE */}
      <div style={{
        position: 'sticky', top: 0, zIndex: 10,
        display: 'grid', gridTemplateColumns: '1fr auto 1fr',
        alignItems: 'center', gap: '8px',
        padding: '8px 14px 6px',
        background: '#050a14cc',
        backdropFilter: 'blur(8px)',
        borderBottom: '1px solid #1b3050',
        boxShadow: '0 2px 12px #000c',
      }}>
        <div style={{ lineHeight: 1 }}>
          <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '11px', color: '#7d93b8', letterSpacing: '0.14em', textTransform: 'uppercase' }}>DEPTH</div>
          <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '28px', color: '#4de3ff', textShadow: '0 0 10px #4de3ff50', lineHeight: 1 }}>
            {currentDepthM.toLocaleString()}m
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px' }}>
          <RoundDots total={totalRounds} current={localRound} />
          <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '12px', color: '#7d93b8', letterSpacing: '0.08em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
            PROMPT {localRound} OF {totalRounds}
          </div>
        </div>
        <div style={{ lineHeight: 1, textAlign: 'right' }}>
          <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '11px', color: '#7d93b8', letterSpacing: '0.14em', textTransform: 'uppercase' }}>SCORE</div>
          <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '28px', color: '#ff5d8f', textShadow: '0 0 10px #ff5d8f50', lineHeight: 1 }}>
            {myTotalScore}
          </div>
        </div>
      </div>

      {/* Content area: prompt/result card + depth ruler */}
      <div style={{ flex: 1, zIndex: 1, position: 'relative', display: 'flex', alignItems: 'flex-start', padding: '16px 0 16px 16px' }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px', minWidth: 0, paddingRight: '8px' }}>
          {!alreadySubmitted ? (
            <>
            {currentPromptText ? (
              <div style={{ background: '#0b1526e8', boxShadow: '0 0 0 2px #1b3050, 0 8px 40px #000c', padding: '18px 18px 14px' }}>
                <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '13px', color: '#4de3ff', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '10px' }}>
                  PROMPT {localRound} OF {totalRounds}
                </div>
                <h2 style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: 'clamp(26px, 6.5vw, 36px)', color: '#e8f1ff', lineHeight: 1.2, letterSpacing: '0.03em', textTransform: 'uppercase', marginBottom: '12px' }}>
                  {currentPromptText}
                </h2>
                <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '14px', color: '#7d93b8', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  ▼ rarer answers sink deeper ▼
                </div>
              </div>
            ) : (
              <div style={{ height: '100px', background: '#0b1526', boxShadow: '0 0 0 1px #1b3050' }} />
            )
            }
            {/* Answer zone — timer + input kept directly under the prompt so */}
            {/* prompt, timer and input stay visible together, keyboard up or down. */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {noMatchText && (
                <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '16px', color: '#ff5d8f', letterSpacing: '0.06em', textTransform: 'uppercase', textAlign: 'center' }}>
                  NO MATCH FOR "{noMatchText}" — TRY AGAIN
                </div>
              )}
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <SonarTimer secondsLeft={secondsLeft} total={ROUND_SECONDS} />
                <input
                  ref={inputRef}
                  className="kp-input"
                  placeholder="type one answer..."
                  value={answer}
                  onChange={(e) => { setAnswer(e.target.value); answerRef.current = e.target.value; if (noMatchText) setNoMatchText(null) }}
                  onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
                  disabled={submitting}
                  autoFocus
                  style={{ flex: 1, width: 'auto', margin: 0, fontSize: '20px', padding: '8px 12px 6px' }}
                />
                <button
                  className={`kp-btn-pink${submitting ? ' kp-btn-scanning' : ''}`}
                  onClick={handleSubmit}
                  disabled={!answer.trim() || submitting}
                  style={{ width: 'auto', flexShrink: 0, padding: '8px 18px 6px', fontSize: '20px' }}
                >
                  {submitting ? '...' : 'DIVE'}
                </button>
              </div>
            </div>
            {/* Fuzzy-match confirmation pops up below the answer zone, leaving the */}
            {/* timer, input and submit in place. */}
            {fuzzyPending && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '20px', color: '#e8f1ff', letterSpacing: '0.06em', textTransform: 'uppercase', textAlign: 'center' }}>
                DID YOU MEAN "{fuzzyPending.matchedAnswer.toUpperCase()}"?
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  style={{ flex: 1, fontFamily: 'var(--font-vt323), monospace', fontSize: '22px', letterSpacing: '0.08em', textTransform: 'uppercase', background: 'transparent', border: '2px solid #ff5d8f', color: '#ff5d8f', cursor: 'pointer', padding: '10px' }}
                  onClick={() => { setFuzzyPending(null); setSubmitting(false); submittingRef.current = false }}
                >
                  NO, RETRY
                </button>
                <button
                  className="kp-btn-cyan"
                  style={{ flex: 1 }}
                  autoFocus
                  onClick={async () => {
                    const corrected = fuzzyPending.matchedAnswer
                    setFuzzyPending(null)
                    submittingRef.current = true
                    setSubmitting(true)
                    try {
                      const res = await fetch('/api/dive/submit', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({
                          date,
                          userId: user!.id,
                          answer: corrected,
                          round: localRoundRef.current,
                          timeMsElapsed: (ROUND_SECONDS - secondsLeft) * 1000,
                        }),
                      })
                      const data = await res.json()
                      if (data.matched) {
                        if (timerRef.current) clearInterval(timerRef.current)
                        const prevDepth = myTotalScore * 10
                        roundResultRef.current = data
                        setRoundResult(data)
                        setMyTotalScore((prev) => prev + (data.score ?? 0))
                        setDescentFromDepth(prevDepth)
                        setDescentPhase('animating')
                        loadRoundLeaderboard(localRoundRef.current)
                      } else {
                        setDescentPhase('done')
                      }
                    } finally {
                      setSubmitting(false)
                      submittingRef.current = false
                    }
                  }}
                >
                  YES
                </button>
              </div>
            </div>
            )}
            </>
          ) : (
            <>
              {roundResult.matched ? (
                <div style={{ background: '#0b1526e8', boxShadow: `0 0 0 2px ${tierColor}50, 0 8px 40px #000c`, padding: '12px 14px 10px', textAlign: 'center' }}>
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '4px' }}>
                    <TierBadge score={roundScore} size={1.25} iconOnly />
                  </div>
                  <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '30px', color: tierColor, textShadow: `0 0 24px ${tierColor}70`, letterSpacing: '0.08em', lineHeight: 1, marginBottom: '4px' }}>
                    {tierLabel}
                  </div>
                  <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '18px', color: '#e8f1ff', letterSpacing: '0.03em', marginBottom: '4px' }}>
                    "{roundResult.matchedAnswer}"
                  </div>
                  <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', color: tierColor, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '4px' }}>
                    +{tierPts} PTS · sink {tierPts * 10}m
                  </div>
                  <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '13px', color: '#7d93b8', letterSpacing: '0.04em' }}>
                    {tierFlavor}
                  </div>
                </div>
              ) : (
                <div style={{ background: '#0b1526e8', boxShadow: '0 0 0 1px #1b3050, 0 8px 40px #000c', padding: '12px 14px', textAlign: 'center' }}>
                  <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '4px' }}>
                    <TierBadge score={0} size={1.25} iconOnly />
                  </div>
                  <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '24px', color: '#7d93b8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '4px' }}>
                    {!answer.trim() ? "TIME'S UP" : 'NO MATCH'}
                  </div>
                  <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '16px', color: '#7d93b8', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                    +0 No Answer
                  </div>
                </div>
              )}

              {/* DESCEND lives here — directly under the result box and above the */}
              {/* THIS STAGE answers — so it's always visible no matter how many */}
              {/* group members have already played. */}
              {descentPhase === 'done' && (
                !isLastRound ? (
                  <button className="kp-btn-cyan" autoFocus onClick={handleNext}>
                    ▼ DESCEND ▼
                  </button>
                ) : (
                  <div style={{ textAlign: 'center', padding: '8px 0' }}>
                    <p className="kp-drift uppercase tracking-wider text-lg">
                      LOADING RESULTS...
                    </p>
                  </div>
                )
              )}

              {roundLeaderboard.length > 0 && (
                <div style={{ background: '#080f1e', boxShadow: '0 0 0 1px #1b3050' }}>
                  <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '12px', color: '#7d93b8', letterSpacing: '0.12em', textTransform: 'uppercase', padding: '6px 12px 4px', borderBottom: '1px solid #1b3050' }}>
                    THIS STAGE
                  </div>
                  {[...roundLeaderboard]
                    .sort((a, b) => {
                      const aMe = a.nickname.toLowerCase() === (user?.nickname ?? '').toLowerCase()
                      const bMe = b.nickname.toLowerCase() === (user?.nickname ?? '').toLowerCase()
                      return aMe ? -1 : bMe ? 1 : 0
                    })
                    .map((entry, i) => {
                      const ec = entry.score != null ? (TIER_COLORS[entry.score] ?? '#7d93b8') : '#1b3050'
                      const isMe = entry.nickname.toLowerCase() === (user?.nickname ?? '').toLowerCase()
                      return (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 12px 4px', borderBottom: i < roundLeaderboard.length - 1 ? '1px solid #1b3050' : 'none', background: isMe ? '#0d2234' : 'transparent' }}>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'baseline', minWidth: 0 }}>
                            <span style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', color: isMe ? '#4de3ff' : '#7d93b8', flexShrink: 0 }}>{entry.nickname.toUpperCase()}</span>
                            <span style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', color: '#e8f1ff', letterSpacing: '0.03em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.answer.toUpperCase()}</span>
                          </div>
                          <span style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '17px', color: ec, textShadow: entry.score != null ? `0 0 8px ${ec}60` : 'none', flexShrink: 0, marginLeft: '8px' }}>
                            {entry.score != null ? `+${entry.score}` : '—'}
                          </span>
                        </div>
                      )
                    })}
                </div>
              )}
            </>
          )}
        </div>

        <DepthRuler depthM={currentDepthM} maxDepthM={5000} memberDepths={memberDepths} />
      </div>

      {/* Descent animation overlay */}
      {descentPhase === 'animating' && roundResult?.matched && (
        <DescentScreen
          fromDepth={descentFromDepth}
          toDepth={myTotalScore * 10}
          tierColor={tierColor}
          tierScore={roundScore}
          onComplete={() => setDescentPhase('done')}
        />
      )}

    </main>
  )
}

export default function DivePage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    }>
      <DiveScreen />
    </Suspense>
  )
}
