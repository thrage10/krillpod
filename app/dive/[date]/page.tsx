'use client'

/**
 * Dive screen — playing one day's Krillion.
 * Route: /dive/[date]
 * Runs the rounds, countdown timer and live scoring. When the dive is over it hands
 * off to the player's group, or shows the recap here if they aren't in one.
 */

import { Suspense } from 'react'
import { useEffect, useLayoutEffect, useState, useRef, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser } from '@/lib/identity'
import { getGameDate } from '@/lib/game-date'
import { MISS_COLOR, TIER_COLORS, TIER_LABELS, TIER_POINTS } from '@/lib/types'
import { bestGroupCode, fetchPodIds } from '@/lib/pod'
import { fetchDay, type Day } from '@/lib/day'
import BackChevron from '@/components/BackChevron'
import DayRecap from '@/components/DayRecap'
import Loading from '@/components/Loading'
import PodGrid, { type PodRow } from '@/components/PodGrid'
import TierBadge from '@/components/TierBadge'

const ROUND_SECONDS = 28 // default per-round timer; a user's round_seconds column overrides it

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

// `recorded`: the round is over with no answer. `correction`: a suggestion, nothing saved yet.
type SubmitReply = RoundResult & { recorded?: boolean; correction?: string; expired?: boolean }

// Send an answer to be scored. Null means it couldn't be: no connection, no reply in time, or
// Krillion is down. Safe to send again, since the server keeps a round's first saved result.
async function sendAnswer(body: { date: string; userId: string; answer: string; round: number; timeMsElapsed: number; final?: boolean }): Promise<SubmitReply | null> {
  try {
    const res = await fetch('/api/dive/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000), // longer than the server waits for Krillion
    })
    return res.ok ? await res.json() : null
  } catch {
    return null
  }
}

const TIER_FLAVOR: Record<number, string> = {
  10: 'Very common. Lots of players named this.',
  15: 'Sounds obscure. Everyone else thought so too.',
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
    <div style={{ position: 'relative', width: '50px', height: '50px', marginLeft: '-5px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <svg style={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)', overflow: 'visible' }} width="50" height="50">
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
            width: '10px',
            height: '10px',
            transform: i < current ? undefined : 'scale(0.8)',
            background: i < current ? '#4de3ff' : '#1b3050',
            boxShadow: i < current ? '0 0 6px #4de3ff80' : 'none',
            transition: 'transform 0.2s, background 0.2s, box-shadow 0.2s',
          }}
        />
      ))}
    </div>
  )
}

// ── OCEAN DESCENT ANIMATION ──────────────────────────────────────────────────────────────

// The water behind every dive screen. Shared, so moving between them never changes the background.
const OCEAN = 'linear-gradient(to bottom, #0a1f3c 0%, #060e1f 55%, #050a14 100%)'

const DESCENT_FADE_MS = 300
const KRILLION_CONSUME_MS = 950 // a Krillion's spin-up and grow-to-fullscreen climax, before the score card

// px is the drawn width; near things (higher speed) rise faster. Sprites are drawn facing left; flip turns them right.
type OceanObjSpec = { type: 'schooler' | 'puffer' | 'rare' | 'deepcut' | 'plankton' | 'bubble' | 'kelp'; x: number; speed: number; px: number; flip?: boolean }

// Top to bottom, one every OCEAN_GAP of screen height, repeating for as deep as the dive goes.
const OCEAN_GAP = 11
const OCEAN_OBJECTS: OceanObjSpec[] = [
  { type: 'schooler', x: 8,  speed: 1.0,  px: 48, flip: true },
  { type: 'puffer',   x: 72, speed: 1.1,  px: 52 },
  { type: 'bubble',   x: 35, speed: 0.7,  px: 12 },
  { type: 'rare',     x: 25, speed: 0.9,  px: 56 },
  { type: 'deepcut',  x: 80, speed: 1.2,  px: 64 },
  { type: 'kelp',     x: 4,  speed: 1.15, px: 12 },
  { type: 'plankton', x: 12, speed: 1.0,  px: 36 },
  { type: 'schooler', x: 65, speed: 0.85, px: 32, flip: true },
  { type: 'bubble',   x: 60, speed: 0.65, px: 8 },
  { type: 'schooler', x: 86, speed: 0.9,  px: 36 },
  { type: 'puffer',   x: 55, speed: 0.95, px: 36, flip: true },
  { type: 'kelp',     x: 92, speed: 1.15, px: 12 },
  { type: 'plankton', x: 78, speed: 0.8,  px: 28 },
  { type: 'deepcut',  x: 15, speed: 1.05, px: 48, flip: true },
  { type: 'schooler', x: 44, speed: 0.9,  px: 36, flip: true },
  { type: 'bubble',   x: 48, speed: 0.6,  px: 6 },
  { type: 'rare',     x: 20, speed: 0.85, px: 40 },
  { type: 'schooler', x: 32, speed: 1.1,  px: 44 },
]

const KELP = '#4a7c59'

// Counts up on its own, so each tick redraws the number and not the whole scene.
function DepthCounter({ from, to, duration }: { from: number; to: number; duration: number }) {
  const [depth, setDepth] = useState(from)
  useEffect(() => {
    const startTime = performance.now()
    let rafId = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, now - startTime) / duration)
      const eased = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)
      setDepth(Math.round(from + (to - from) * eased))
      if (t < 1) rafId = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(rafId)
  }, [from, to, duration])
  return <>{depth.toLocaleString()}m</>
}

// Fades in over the prompt, sinks, calls onArrive, then fades out over the result once `leaving`.
function DescentScreen({ fromDepth, toDepth, tierColor, tierScore, leaving, onArrive, onGone }: {
  fromDepth: number; toDepth: number; tierColor: string; tierScore: number; leaving: boolean; onArrive: () => void; onGone: () => void
}) {
  const duration = Math.max(1800, 1200 + (toDepth - fromDepth) * 3)
  const travel = duration * 0.07 // how far the scene rises, in % of screen height
  const isKrillion = tierScore === 100

  useEffect(() => {
    // Puts the phone keyboard away; the prompt's input is still mounted underneath.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const timer = setTimeout(onArrive, duration)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one descent per mount
  }, [])

  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(onGone, isKrillion ? KRILLION_CONSUME_MS : DESCENT_FADE_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when leaving starts
  }, [leaving])

  const scenery: (OceanObjSpec & { y: number })[] = []
  for (let i = 0; i * OCEAN_GAP < 100 + travel * 1.2; i++) {
    scenery.push({ ...OCEAN_OBJECTS[i % OCEAN_OBJECTS.length], y: i * OCEAN_GAP })
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, overflow: 'hidden', background: OCEAN, pointerEvents: leaving ? 'none' : undefined, animation: leaving ? (isKrillion ? 'none' : `kp-fade-out ${DESCENT_FADE_MS}ms ease-in-out both`) : `kp-fade-in ${DESCENT_FADE_MS}ms ease-in-out both` }}>
      {scenery.map((obj, i) => (
        <div key={i} style={{ position: 'absolute', left: `${obj.x}%`, top: `${obj.y}%`, zIndex: 2, willChange: 'transform', animation: `kp-descent-scroll ${duration}ms cubic-bezier(0.45, 0, 0.55, 1) both`, '--kp-rise': `${-travel * obj.speed}vh` } as React.CSSProperties}>
          {obj.type === 'bubble' ? (
            <svg width={obj.px} height={obj.px} viewBox="0 0 12 12">
              <circle cx="6" cy="6" r="5" fill="none" stroke="#4de3ff" strokeWidth="1.5" opacity="0.4" />
              <circle cx="4" cy="4" r="1.5" fill="white" opacity="0.25" />
            </svg>
          ) : obj.type === 'kelp' ? (
            <svg width="12" height="90" viewBox="0 0 12 90">
              <path d="M6 90 Q10 72 6 58 Q2 44 6 30 Q10 16 6 2" stroke={KELP} strokeWidth="2.5" fill="none" strokeLinecap="round" />
              <ellipse cx="9" cy="18" rx="4" ry="8" fill={KELP} opacity="0.75" transform="rotate(20 9 18)" />
              <ellipse cx="3" cy="42" rx="4" ry="8" fill={KELP} opacity="0.75" transform="rotate(-20 3 42)" />
              <ellipse cx="9" cy="66" rx="4" ry="8" fill={KELP} opacity="0.75" transform="rotate(20 9 66)" />
            </svg>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/sprites/${obj.type}.png`} alt="" width={obj.px} height={obj.px} style={{ display: 'block', opacity: 0.75, transform: obj.flip ? 'scaleX(-1)' : undefined }} />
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
      {tierScore === 100 && (
        // The gold shockwave that rings out as the Krillion lands.
        <div data-kp-krillion-burst style={{ position: 'absolute', left: '50%', top: '50%', zIndex: 5, width: '120px', height: '120px', borderRadius: '50%', border: '3px solid #ffd166', boxShadow: '0 0 30px #ffd16688, inset 0 0 20px #ffd16655', animation: 'kp-krillion-burst 0.9s ease-out both' }} />
      )}
      <div style={{ position: 'absolute', left: '50%', top: '50%', zIndex: isKrillion && leaving ? 20 : 6, animation: 'kp-sink-bob 1.8s ease-in-out infinite' }}>
        {tierScore > 0 && (
          <>
            {isKrillion ? (
              // The krill spins fast the whole way down (outer), popping in on arrival then
              // zooming up to swallow the screen on the way out (inner).
              <div data-kp-krillion-spin style={{ animation: `kp-krillion-spin ${leaving ? '0.16s' : '0.3s'} linear infinite` }}>
                <div
                  data-kp-krillion-scale
                  style={{ animation: leaving
                    ? `kp-krillion-consume ${KRILLION_CONSUME_MS}ms cubic-bezier(0.55, 0, 0.9, 0.25) both`
                    : 'kp-krillion-pop 0.5s cubic-bezier(0.18, 0.9, 0.2, 1) both' }}
                >
                  <TierBadge score={tierScore} size={3} iconOnly />
                </div>
              </div>
            ) : (
              <TierBadge score={tierScore} size={3} iconOnly />
            )}
            {/* Out of flow, so the sprite stays centred whatever the label's length. Hidden once the Krillion starts swallowing the screen. */}
            {!(isKrillion && leaving) && (
              <div style={{ position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)', marginTop: '10px', whiteSpace: 'nowrap', fontFamily: 'var(--font-vt323), monospace', fontSize: 'min(44px, 11vw)', color: tierColor, textShadow: `0 0 20px ${tierColor}80, 0 2px 6px #040810`, letterSpacing: '0.1em', textTransform: 'uppercase', lineHeight: 1, animation: isKrillion ? 'kp-fade-in 0.45s ease 0.5s both' : undefined }}>
                {TIER_LABELS[tierScore]}
              </div>
            )}
          </>
        )}
      </div>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, textAlign: 'center', padding: '24px 0 0', pointerEvents: 'none' }}>
        <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '13px', color: '#7d93b8', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: '2px' }}>DEPTH</div>
        <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '58px', color: '#4de3ff', textShadow: '0 0 24px #4de3ff80', lineHeight: 1 }}><DepthCounter from={fromDepth} to={toDepth} duration={duration} /></div>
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
  const [roundSeconds, setRoundSeconds] = useState(ROUND_SECONDS) // this player's round length (drives the dial)
  const [localRound, setLocalRound] = useState(1)
  const [myTotalScore, setMyTotalScore] = useState(0)
  const [isGameComplete, setIsGameComplete] = useState(false)
  const [soloDay, setSoloDay] = useState<Day | null>(null)
  const [expired, setExpired] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [roundLeaderboard, setRoundLeaderboard] = useState<{ nickname: string; answer: string; score: number | null }[]>([])
  const [noMatchText, setNoMatchText] = useState<string | null>(null)
  const [problemText, setProblemText] = useState<string | null>(null)
  const [fuzzyPending, setFuzzyPending] = useState<string | null>(null) // the suggested answer
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [justEnteredRound, setJustEnteredRound] = useState(true)
  const [descentPhase, setDescentPhase] = useState<'idle' | 'animating' | 'arriving' | 'done'>('idle')
  const [podRows, setPodRows] = useState<PodRow[]>([])

  const answerRef = useRef('')
  const submittingRef = useRef(false)
  const roundResultRef = useRef<RoundResult | null>(null)
  const localRoundRef = useRef(1)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const roundEndsAtRef = useRef(0)
  const roundSecondsRef = useRef(ROUND_SECONDS) // mirror of roundSeconds for the memoised timer callbacks
  const rejectedRef = useRef<string | null>(null) // the typed answer whose suggestion they said no to
  const aliveRef = useRef(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const isGameCompleteRef = useRef(false)
  const totalRoundsRef = useRef(7)
  const podIdsRef = useRef<string[]>([])

  // How the pod did on a round you've finished, and on every round before it. Nothing from
  // rounds ahead of you, so no answers are given away.
  const loadPodResults = useCallback(async (throughRound: number) => {
    const { data } = await createClient()
      .from('submissions')
      .select('user_id, round, raw_answer, matched_answer, score, users(nickname)')
      .eq('prompt_date', date)
      .in('user_id', podIdsRef.current)
      .lte('round', throughRound)
    if (!data || localRoundRef.current !== throughRound) return // you've moved on

    // Typed as an array, but a to-one join returns a single row.
    const subs = data.map(s => ({ ...s, nickname: (s.users as unknown as { nickname: string } | null)?.nickname ?? '?' }))
    const rows = new Map<string, PodRow>()
    for (const s of subs) {
      const row: PodRow = rows.get(s.user_id) ?? { userId: s.user_id, nickname: s.nickname, scores: {} }
      row.scores[s.round] = s.score
      rows.set(s.user_id, row)
    }
    setPodRows([...rows.values()])
    setRoundLeaderboard(subs
      .filter(s => s.round === throughRound)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .map(s => ({ nickname: s.nickname, answer: s.matched_answer ?? s.raw_answer ?? '—', score: s.score })))
  }, [date])

  const startTimer = useCallback((roundStartedAt: string) => {
    if (timerRef.current) clearInterval(timerRef.current)
    roundEndsAtRef.current = new Date(roundStartedAt).getTime() + roundSecondsRef.current * 1000

    function tick() {
      const remaining = Math.max(0, Math.ceil((roundEndsAtRef.current - Date.now()) / 1000))
      setSecondsLeft(remaining)

      // If an answer is still being checked, wait for it. The timer keeps running so
      // the round still ends if that answer isn't accepted.
      if (remaining === 0 && !roundResultRef.current && !submittingRef.current) autoSubmit()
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

  useEffect(() => {
    aliveRef.current = true
    return () => { aliveRef.current = false }
  }, [])

  // The round's result is saved: show it.
  const finishRound = useCallback((data: RoundResult) => {
    if (timerRef.current) clearInterval(timerRef.current)
    roundResultRef.current = data
    setRoundResult(data)
    setMyTotalScore((prev) => prev + (data.score ?? 0))
    setDescentPhase(data.matched ? 'animating' : 'done')
    setProblemText(null)
    setSubmitting(false)
    submittingRef.current = false
    loadPodResults(localRoundRef.current)
  }, [loadPodResults])

  const autoSubmit = useCallback(async () => {
    // The timer expired: this is the round's FINAL submission. We send final:true
    // so the server records a row even on no answer / no match — so every round the
    // player reached is counted (fixes the "played but one round timed out" case).
    // It also takes any "did you mean" suggestion, as if the player had said yes,
    // unless they already said no to it.
    if (timerRef.current) clearInterval(timerRef.current)
    submittingRef.current = true
    setSubmitting(true)
    setFuzzyPending(null)
    setNoMatchText(null)
    const typed = answerRef.current.trim()
    const send = () => sendAnswer({
      date,
      userId: user!.id,
      answer: typed === rejectedRef.current ? '' : typed,
      round: localRoundRef.current,
      timeMsElapsed: roundSecondsRef.current * 1000,
      final: true,
    })

    // Don't move on until it's saved: a round with nothing saved would be played again after a refresh.
    let data = await send()
    while (!data) {
      if (!aliveRef.current) return
      setProblemText("COULDN'T SAVE THIS ROUND — RETRYING")
      await new Promise((res) => setTimeout(res, 2000))
      if (!aliveRef.current) return
      data = await send()
    }
    if (!aliveRef.current) return
    if (data.expired) { expireDive(); return }
    finishRound(data)
  }, [date, user, finishRound, expireDive])

  // Fetch the descent's sprites up front, so none pop in halfway down.
  useEffect(() => {
    for (const name of ['plankton', 'tooclever', 'schooler', 'rare', 'deepcut', 'krillion', 'puffer']) {
      new Image().src = `/sprites/${name}.png`
    }
  }, [])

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

      // A per-user round length (null → the default). Loaded before any timer starts.
      const { data: userRow } = await supabase.from('users').select('round_seconds').eq('id', localUser!.id).maybeSingle()
      if (cancelled) return
      const rs = (userRow?.round_seconds as number | null) ?? ROUND_SECONDS
      roundSecondsRef.current = rs
      setRoundSeconds(rs)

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
          if (roundResultRef.current && sub.round === localRoundRef.current) loadPodResults(localRoundRef.current)
        })
        .subscribe()
    }

    setup()

    return () => {
      cancelled = true
      channel?.unsubscribe()
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [date, router, startTimer, loadPodResults])

  // Check an answer: what they typed, or the suggestion they said yes to.
  async function submitAnswer(text: string) {
    if (!text || submittingRef.current || roundResultRef.current) return
    const suggestion = fuzzyPending
    submittingRef.current = true
    rejectedRef.current = null
    setSubmitting(true)
    setNoMatchText(null)
    setProblemText(null)
    setFuzzyPending(null)

    const data = await sendAnswer({
      date,
      userId: user!.id,
      answer: text,
      round: localRoundRef.current,
      timeMsElapsed: (roundSecondsRef.current - secondsLeft) * 1000,
    })
    if (!aliveRef.current) return

    if (data?.expired) {
      expireDive()
      return
    }
    if (data?.matched || data?.recorded) {
      // Accepted by Krillion, or this round was already saved (say, in another tab)
      finishRound(data)
      return
    }
    if (Date.now() >= roundEndsAtRef.current) {
      // Time ran out during the check: take any suggestion without showing it
      autoSubmit()
      return
    }

    if (!data) {
      // Never got checked: put everything back so they can press it again
      setProblemText("COULDN'T CHECK YOUR ANSWER — TRY AGAIN")
      setFuzzyPending(suggestion)
    } else if (data.correction) {
      // Krillion recognised a fuzzy correction — ask user to confirm
      setFuzzyPending(data.correction)
    } else {
      // No match — show inline error, keep timer running so they can retry
      setNoMatchText(text)
      setAnswer('')
      answerRef.current = ''
    }
    setSubmitting(false)
    submittingRef.current = false
  }

  const handleSubmit = () => submitAnswer(answerRef.current.trim())
  const acceptCorrection = () => submitAnswer(fuzzyPending ?? '')

  function rejectCorrection() {
    if (submittingRef.current) return // time just ran out and took it
    rejectedRef.current = answerRef.current.trim()
    setFuzzyPending(null)
    setProblemText(null)
    inputRef.current?.focus()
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
      setPodRows([])
      setNoMatchText(null)
      setProblemText(null)
      setFuzzyPending(null)
      rejectedRef.current = null
      setAnswer('')
      setDescentPhase('idle')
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
    }, 200) // kp-dive-out's length
  }

  const totalRounds = promptIds?.length ?? 7
  const currentPromptId = promptIds?.[localRound - 1] ?? null
  const currentPromptText = currentPromptId ? (promptTexts[currentPromptId] ?? '') : ''
  const isLastRound = localRound >= totalRounds

  const descending = descentPhase === 'animating'
  // The prompt stays put until the descent has covered it.
  const alreadySubmitted = !!roundResult && !descending
  const roundScore = roundResult?.matched ? (roundResult.score ?? 0) : 0
  const tierPts = TIER_POINTS[roundScore] ?? roundScore
  const descentFromDepth = (myTotalScore - tierPts) * 10 // the total already includes this round
  const tierLabel = (TIER_LABELS[roundScore] ?? '').toUpperCase()
  const tierColor = TIER_COLORS[tierPts] ?? '#7d93b8'
  const tierFlavor = TIER_FLAVOR[tierPts] ?? ''

  // Its own slot beside every screen below, so it can fade out over whichever comes next.
  const descent = (descending || descentPhase === 'arriving') && roundResult?.matched && (
    <DescentScreen
      fromDepth={descentFromDepth}
      toDepth={myTotalScore * 10}
      tierColor={tierColor}
      tierScore={roundScore}
      leaving={descentPhase === 'arriving'}
      onArrive={() => setDescentPhase('arriving')}
      onGone={() => setDescentPhase('done')}
    />
  )

  const finished = isGameComplete || (isLastRound && !!roundResult && !descending)
  if (!promptIds || (finished && !soloDay)) {
    return (
      <>
        <Loading key="loading" style={{ background: OCEAN }}>
          {loadFailed ? <button className="kp-btn-cyan" style={{ width: 'auto' }} onClick={() => window.location.reload()}>COULDN&apos;T LOAD YOUR DIVE — RETRY</button> : undefined}
        </Loading>
        {descent}
      </>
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
        <div className="kp-column">
          <BackChevron label="Home" onClick={() => router.push('/group')} />
          <h1 className="kp-pink text-4xl tracking-widest uppercase mb-1" style={{ textShadow: '0 0 20px #ff5d8f4d' }}>DIVE COMPLETE</h1>
        </div>
        <DayRecap day={soloDay} isToday={date === getGameDate()} myUserId={user?.id} selectedId={user?.id} />
      </main>
    )
  }

  // ── ACTIVE GAME ────────────────────────────────────────────────────────────
  const shownScore = descending ? descentFromDepth / 10 : myTotalScore

  return (
    <>
      <main
        key="game"
        className="flex flex-col w-full max-w-md mx-auto"
        style={{ padding: 0, minHeight: '100dvh', position: 'relative' }}
      >
        {/* Ocean gradient background */}
        <div style={{
          position: 'fixed', inset: 0,
          background: OCEAN,
          zIndex: 0, pointerEvents: 'none',
        }} />

        {/* HUD: DEPTH | dots + label | SCORE */}
        <div className="kp-appear" style={{
          position: 'sticky', top: 0, zIndex: 10,
          display: 'grid', gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center', gap: '8px',
          padding: '8px 16px 6px',
          background: '#050a14cc',
          backdropFilter: 'blur(8px)',
          borderBottom: '1px solid #1b3050',
          boxShadow: '0 2px 12px #000c',
        }}>
          <div style={{ lineHeight: 1 }}>
            <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '11px', color: '#7d93b8', letterSpacing: '0.14em', textTransform: 'uppercase' }}>DEPTH</div>
            <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '28px', color: '#4de3ff', textShadow: '0 0 10px #4de3ff50', lineHeight: 1 }}>
              {(shownScore * 10).toLocaleString()}m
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
              {shownScore}
            </div>
          </div>
        </div>

        {/* Content area: prompt/result card, then how the pod is doing. Only this moves between
            prompts; the water and the HUD hold still. */}
        <div className={isTransitioning ? 'kp-dive-out' : justEnteredRound ? 'kp-dive-in' : undefined} style={{ flex: 1, zIndex: 1, position: 'relative', padding: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {!alreadySubmitted ? (
              <>
              {currentPromptText ? (
                <div style={{ background: '#0b1526e8', boxShadow: '0 0 0 2px #1b3050, 0 8px 40px #000c', padding: '18px', textAlign: 'center' }}>
                  <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '13px', color: '#4de3ff', letterSpacing: '0.12em', textTransform: 'uppercase', marginBottom: '10px' }}>
                    PROMPT {localRound} OF {totalRounds}
                  </div>
                  <h2 style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: 'clamp(26px, 6.5vw, 36px)', color: '#e8f1ff', lineHeight: 1.2, letterSpacing: '0.03em', textTransform: 'uppercase' }}>
                    {currentPromptText}
                  </h2>
                </div>
              ) : (
                <div style={{ height: '100px', background: '#0b1526', boxShadow: '0 0 0 1px #1b3050' }} />
              )
              }
              {/* Answer zone — timer + input kept directly under the prompt so */}
              {/* prompt, timer and input stay visible together, keyboard up or down. */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <SonarTimer secondsLeft={secondsLeft} total={roundSeconds} />
                  <input
                    ref={inputRef}
                    className="kp-input"
                    placeholder="type one answer..."
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={answer}
                    // Never disabled: that would drop focus and close the phone keyboard. Typing is
                    // ignored for the moment an answer is being checked instead.
                    onChange={(e) => {
                      if (submittingRef.current) return
                      setAnswer(e.target.value)
                      answerRef.current = e.target.value
                      setNoMatchText(null)
                      setProblemText(null)
                      setFuzzyPending(null)
                    }}
                    // With a suggestion showing, Enter takes it.
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' || e.repeat) return
                      if (fuzzyPending) acceptCorrection()
                      else handleSubmit()
                    }}
                    autoFocus
                    style={{ flex: 1, width: 'auto', minWidth: 0, margin: 0, fontSize: '20px', padding: '8px 12px 6px' }}
                  />
                  <button
                    className={`kp-btn-pink${submitting || descending ? ' kp-btn-scanning' : ''}`}
                    onMouseDown={(e) => e.preventDefault()} // keep focus in the input
                    onClick={handleSubmit}
                    disabled={!answer.trim() || submitting || descending}
                    style={{ width: 'auto', minWidth: 'calc(36px + 4.4ch)', flexShrink: 0, padding: '8px 18px 6px', fontSize: '20px' }} // DIVE's width, so "..." doesn't resize the input
                  >
                    {submitting || descending ? '...' : 'DIVE'}
                  </button>
                </div>
                {/* Under the input, so the input stays put */}
                {(problemText || noMatchText) && (
                  <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '16px', color: '#ff5d8f', letterSpacing: '0.06em', textTransform: 'uppercase', textAlign: 'center' }}>
                    {problemText ?? `NO MATCH FOR "${noMatchText}" — TRY AGAIN`}
                  </div>
                )}
              </div>
              {/* Fuzzy-match confirmation pops up below the answer zone, leaving the */}
              {/* timer, input and submit in place. */}
              {fuzzyPending && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '20px', color: '#e8f1ff', letterSpacing: '0.06em', textTransform: 'uppercase', textAlign: 'center' }}>
                  DID YOU MEAN "{fuzzyPending.toUpperCase()}"?
                </div>
                {/* These buttons draw a 6px outline outside their box: the padding and gap leave room for it. */}
                <div style={{ display: 'flex', gap: '22px', padding: '6px' }}>
                  <button
                    className="kp-btn-pink-outline"
                    style={{ flex: 1, minWidth: 0, padding: '10px 4px 8px', whiteSpace: 'nowrap', fontSize: 'clamp(18px, 5.6vw, 22px)' }}
                    onMouseDown={(e) => e.preventDefault()} // keep focus in the input
                    onClick={rejectCorrection}
                  >
                    NO, RETRY
                  </button>
                  <button
                    className="kp-btn-cyan"
                    style={{ flex: 1, minWidth: 0, padding: '10px 4px 8px', whiteSpace: 'nowrap', fontSize: 'clamp(18px, 5.6vw, 22px)' }}
                    onClick={acceptCorrection}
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
                      <TierBadge score={roundScore} size={1} iconOnly />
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
                      <TierBadge score={0} size={1} iconOnly />
                    </div>
                    <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '24px', color: MISS_COLOR, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '4px' }}>
                      {!answer.trim() ? "TIME'S UP" : 'NO MATCH'}
                    </div>
                    <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '16px', color: MISS_COLOR, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                      +0 No Answer
                    </div>
                  </div>
                )}

                {/* DESCEND lives here — directly under the result box and above the */}
                {/* THIS STAGE answers — so it's always visible no matter how many */}
                {/* group members have already played. */}
                <button className="kp-btn-cyan" autoFocus onClick={handleNext} style={{ margin: '6px', width: 'calc(100% - 12px)' }}>
                  ▼ DESCEND ▼
                </button>

                {roundLeaderboard.length > 0 && (
                  <div className="kp-appear" style={{ background: '#080f1e', boxShadow: '0 0 0 1px #1b3050' }}>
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
                        const ec = TIER_COLORS[entry.score ?? 0] ?? MISS_COLOR
                        const isMe = entry.nickname.toLowerCase() === (user?.nickname ?? '').toLowerCase()
                        return (
                          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '5px 12px 4px', borderBottom: i < roundLeaderboard.length - 1 ? '1px solid #1b3050' : 'none', background: isMe ? '#0d2234' : 'transparent' }}>
                            <div style={{ display: 'flex', gap: '8px', alignItems: 'baseline', minWidth: 0 }}>
                              <span style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', color: isMe ? '#4de3ff' : '#7d93b8', flexShrink: 0 }}>{entry.nickname.toUpperCase()}</span>
                              <span style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', color: '#e8f1ff', letterSpacing: '0.03em', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.answer.toUpperCase()}</span>
                            </div>
                            <span style={{ display: 'flex', alignItems: 'baseline', gap: '6px', fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', color: ec, textShadow: `0 0 8px ${ec}40`, flexShrink: 0, marginLeft: '8px', textTransform: 'uppercase' }}>
                              +{entry.score ?? 0}
                              <span style={{ fontSize: '13px', letterSpacing: '0.04em' }}>{TIER_LABELS[entry.score ?? 0] ?? 'No answer'}</span>
                            </span>
                          </div>
                        )
                      })}
                  </div>
                )}
              </>
            )}
            {/* Between prompts only: nothing to distract from answering */}
            {alreadySubmitted && podRows.length > 0 && <div className="kp-appear"><PodGrid rows={podRows} rounds={totalRounds} myUserId={user?.id} /></div>}
          </div>
        </div>
      </main>
      {descent}
    </>
  )
}

export default function DivePage() {
  // Next keeps this screen alive when you leave it. Start over on the way out, so coming back picks
  // up at the first unanswered prompt like a refresh does. The old round's result left on screen
  // would let DESCEND skip one.
  const [visit, setVisit] = useState(0)
  useLayoutEffect(() => () => setVisit(v => v + 1), [])

  return (
    <Suspense fallback={<Loading style={{ background: OCEAN }} />}>
      <DiveScreen key={visit} />
    </Suspense>
  )
}
