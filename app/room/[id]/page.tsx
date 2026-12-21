'use client'

import { Suspense } from 'react'
import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser } from '@/lib/identity'
import type { Room, Submission, Answer } from '@/lib/types'
import { TIER_LABELS, TIER_POINTS } from '@/lib/types'
import TierBadge from '@/components/TierBadge'

const ROUND_SECONDS = 28

type RoomMember = { user_id: string; status: string; users: { nickname: string } }
type RoundResult = { matched: boolean; matchedAnswer: string | null; score: number | null; exact: boolean | null }
type CompletedPlayer = { nickname: string; total: number }
type PostgameRound = { round: number; promptText: string; userAnswer: string | null; userScore: number | null; answers: Answer[]; expanded: boolean }

const TIER_ORDER = [10, 30, 60, 80, 100] as const

const TIER_COLORS: Record<number, string> = {
  10: '#4a7c59',
  30: '#4de3ff',
  60: '#ff4444',
  80: '#b06aff',
  100: '#ff5d8f',
}

const TIER_FLAVOR: Record<number, string> = {
  10: 'Very common. Lots of players named this.',
  30: 'A solid answer. Well done.',
  60: 'Genuinely uncommon. Nice pull.',
  80: 'Deep water. Few go this far.',
  100: 'The abyss. Almost no one survives here.',
}

function TierBarChart({ allAnswers, userScores }: { allAnswers: Answer[][]; userScores: (number | null)[] }) {
  const counts: Record<number, number> = { 10: 0, 30: 0, 60: 0, 80: 0, 100: 0 }
  allAnswers.flat().forEach(a => { counts[a.score] = (counts[a.score] ?? 0) + 1 })
  const total = Object.values(counts).reduce((s, c) => s + c, 0)
  if (total === 0) return null
  const max = Math.max(...Object.values(counts))
  const BAR_W = 36, GAP = 10, H = 72, LABEL_H = 22
  const W = TIER_ORDER.length * BAR_W + (TIER_ORDER.length - 1) * GAP
  const userTiers = new Set(userScores.filter(Boolean).map(s => TIER_POINTS[s!] ?? s!))
  const SHORT: Record<number, string> = { 10: 'PLNK', 30: 'SCHL', 60: 'RARE', 80: 'DEEP', 100: 'KRIL' }
  return (
    <svg width={W} height={H + LABEL_H} style={{ display: 'block', margin: '0 auto', overflow: 'visible' }}>
      {TIER_ORDER.map((tier, i) => {
        const h = max > 0 ? Math.max(3, Math.round((counts[tier] / max) * H)) : 3
        const x = i * (BAR_W + GAP)
        const isUser = userTiers.has(tier)
        return (
          <g key={tier}>
            <rect x={x} y={H - h} width={BAR_W} height={h}
              fill={isUser ? '#4de3ff' : '#1b3050'}
              style={{ filter: isUser ? 'drop-shadow(0 0 6px #4de3ff)' : 'none' }}
            />
            <text x={x + BAR_W / 2} y={H + LABEL_H - 4} textAnchor="middle"
              fill={isUser ? '#4de3ff' : '#7d93b8'}
              style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '11px', letterSpacing: '0.04em' }}
            >
              {SHORT[tier]}
            </text>
          </g>
        )
      })}
    </svg>
  )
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

function DepthRuler({ depthM, maxDepthM }: { depthM: number; maxDepthM: number }) {
  const H = 200
  const markerY = maxDepthM > 0
    ? Math.min(H - 10, Math.max(10, (depthM / maxDepthM) * H))
    : 10
  return (
    <div style={{ width: '44px', flexShrink: 0, paddingTop: '2px' }}>
      <svg width="44" height={H + 12} style={{ overflow: 'visible' }}>
        <line x1="10" y1="0" x2="10" y2={H} stroke="#1b3050" strokeWidth="1" />
        <line x1="6" y1="0" x2="14" y2="0" stroke="#1b3050" strokeWidth="1" />
        <text x="16" y="8" fill="#7d93b870" fontSize="9" fontFamily="monospace">0m</text>
        <line x1="6" y1={H} x2="14" y2={H} stroke="#1b3050" strokeWidth="1" />
        <text x="16" y={H + 4} fill="#7d93b870" fontSize="9" fontFamily="monospace">
          -{Math.round(maxDepthM / 1000)}km
        </text>
        {depthM > 0 && (
          <>
            <line x1="2" y1={markerY} x2="18" y2={markerY} stroke="#ff5d8f30" strokeWidth="1" strokeDasharray="2 2" />
            <circle cx="10" cy={markerY} r="4" fill="#ff5d8f" style={{ filter: 'drop-shadow(0 0 5px #ff5d8f)' }} />
            <text x="20" y={Math.max(markerY + 4, 12)} fill="#ff5d8f" fontSize="10" fontFamily="monospace" letterSpacing="0.06em">
              YOU
            </text>
          </>
        )}
      </svg>
    </div>
  )
}

function RoomPageInner() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const user = getLocalUser()

  const [room, setRoom] = useState<Room | null>(null)
  const [groupCode, setGroupCode] = useState<string | null>(null)
  const [promptTexts, setPromptTexts] = useState<Record<string, string>>({})
  const [members, setMembers] = useState<RoomMember[]>([])
  const [submissions, setSubmissions] = useState<(Submission & { nickname: string })[]>([])
  const [answer, setAnswer] = useState('')
  const [roundResult, setRoundResult] = useState<RoundResult | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(ROUND_SECONDS)
  const [localRound, setLocalRound] = useState(1)
  const [myTotalScore, setMyTotalScore] = useState(0)
  const [completedLeaderboard, setCompletedLeaderboard] = useState<CompletedPlayer[]>([])
  const [isGameComplete, setIsGameComplete] = useState(false)
  const [roundLeaderboard, setRoundLeaderboard] = useState<{ nickname: string; answer: string; score: number | null }[]>([])
  const [noMatchText, setNoMatchText] = useState<string | null>(null)
  const [fuzzyPending, setFuzzyPending] = useState<{ matchedAnswer: string; score: number | null; data: any } | null>(null)
  const [isTransitioning, setIsTransitioning] = useState(false)
  const [justEnteredRound, setJustEnteredRound] = useState(false)
  const [postgameData, setPostgameData] = useState<PostgameRound[]>([])
  const [answerSearch, setAnswerSearch] = useState<Record<number, string>>({})

  const answerRef = useRef('')
  const submittingRef = useRef(false)
  const roundResultRef = useRef<RoundResult | null>(null)
  const localRoundRef = useRef(1)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const isGameCompleteRef = useRef(false)
  const totalRoundsRef = useRef(7)
  const roomRef = useRef<Room | null>(null)

  const loadCompletedPlayers = useCallback(async () => {
    const supabase = createClient()
    const { data } = await supabase
      .from('submissions')
      .select('user_id, score, users(nickname)')
      .eq('room_id', id)

    if (!data) return

    const userMap: Record<string, { nickname: string; total: number; count: number }> = {}
    data.forEach((s: any) => {
      const uid = s.user_id
      if (!userMap[uid]) userMap[uid] = { nickname: s.users?.nickname ?? '?', total: 0, count: 0 }
      userMap[uid].count++
      if (s.score != null) {
        userMap[uid].total += s.score
      }
    })

    const total = totalRoundsRef.current
    const completed = Object.values(userMap)
      .filter((u) => u.count >= total)
      .sort((a, b) => b.total - a.total)
      .map(({ nickname, total: pts }) => ({ nickname, total: pts }))

    setCompletedLeaderboard(completed)
  }, [id])

  const loadRoundLeaderboard = useCallback(async (roundNum: number) => {
    const supabase = createClient()
    const { data } = await supabase
      .from('submissions')
      .select('user_id, raw_answer, matched_answer, score, users(nickname)')
      .eq('room_id', id)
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
  }, [id])

  const loadPostgame = useCallback(async () => {
    if (!room || !user) return
    const supabase = createClient()
    const { data: prompts } = await supabase
      .from('prompts')
      .select('id, prompt_text, answers')
      .in('id', room.prompt_ids ?? [])
    const { data: userSubs } = await supabase
      .from('submissions')
      .select('round, matched_answer, raw_answer, score')
      .eq('room_id', id)
      .eq('user_id', user.id)
    const subsByRound: Record<number, { answer: string | null; score: number | null }> = {}
    ;(userSubs ?? []).forEach((s: any) => {
      subsByRound[s.round] = { answer: s.matched_answer ?? s.raw_answer ?? null, score: s.score }
    })
    const pgData: PostgameRound[] = (room.prompt_ids ?? []).map((promptId, idx) => {
      const round = idx + 1
      const prompt = (prompts ?? []).find((p: any) => p.id === promptId)
      const sub = subsByRound[round]
      return {
        round,
        promptText: prompt?.prompt_text ?? '',
        userAnswer: sub?.answer ?? null,
        userScore: sub?.score ?? null,
        answers: (prompt?.answers ?? []) as Answer[],
        expanded: false,
      }
    })
    setPostgameData(pgData)
  }, [id, room, user])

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

  const autoSubmit = useCallback(async () => {
    if (!answerRef.current.trim()) {
      // No answer typed — skip submission, just advance the round
      if (timerRef.current) clearInterval(timerRef.current)
      const noAnswer: RoundResult = { matched: false, matchedAnswer: null, score: null, exact: null }
      roundResultRef.current = noAnswer
      setRoundResult(noAnswer)
      loadRoundLeaderboard(localRoundRef.current)
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    const currentAnswer = answerRef.current.trim()

    const res = await fetch('/api/room/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        roomId: id,
        userId: user!.id,
        answer: currentAnswer || '—',
        round: localRoundRef.current,
        timeMsElapsed: ROUND_SECONDS * 1000,
      }),
    })
    const data = await res.json()
    roundResultRef.current = data
    setRoundResult(data)
    if (data.matched) {
      setMyTotalScore((prev) => prev + (TIER_POINTS[data.score ?? 0] ?? 0))
    }
    setSubmitting(false)
    submittingRef.current = false
    loadRoundLeaderboard(localRoundRef.current)
  }, [id, user, loadRoundLeaderboard])

  // Trigger async leaderboard when last round is submitted
  useEffect(() => {
    if (!roundResult || !room || room.mode !== 'async') return
    if (localRound < totalRoundsRef.current) return
    if (isGameCompleteRef.current) return
    isGameCompleteRef.current = true
    setIsGameComplete(true)
    loadCompletedPlayers()
    loadPostgame()
  }, [roundResult, room, localRound, loadCompletedPlayers, loadPostgame])

  useEffect(() => {
    if (!user) { router.push('/'); return }

    const supabase = createClient()
    let channel: ReturnType<typeof supabase.channel> | null = null
    let cancelled = false

    async function setup() {
      const { data: r } = await supabase
        .from('rooms')
        .select('*')
        .eq('id', id)
        .single()

      if (!r) { router.push('/'); return }

      if (r.prompt_ids?.length) {
        totalRoundsRef.current = r.prompt_ids.length
        const { data: ps } = await supabase
          .from('prompts')
          .select('id, prompt_text')
          .in('id', r.prompt_ids)
        const map: Record<string, string> = {}
        ps?.forEach((p: { id: string; prompt_text: string }) => { map[p.id] = p.prompt_text })
        setPromptTexts(map)
      }

      if (r.group_id) {
        const { data: g } = await supabase
          .from('groups')
          .select('invite_code')
          .eq('id', r.group_id)
          .single()
        if (g) setGroupCode(g.invite_code)
      }

      if (cancelled) return

      // For async rooms, start the user at their own first unanswered round,
      // not the server's current_round (which advances as others finish).
      let userStartRound = r.mode === 'sync' ? (r.current_round ?? 1) : 1
      if (r.mode === 'async' && user) {
        const { data: userSubs } = await supabase
          .from('submissions')
          .select('round, score')
          .eq('room_id', id)
          .eq('user_id', user.id)
        const completedCount = (userSubs ?? []).length
        const totalScore = (userSubs ?? []).reduce((sum: number, s: any) => sum + (s.score ?? 0), 0)
        setMyTotalScore(totalScore)
        userStartRound = Math.min(completedCount + 1, (r.prompt_ids ?? []).length || 1)
        if (completedCount > 0 && completedCount >= ((r.prompt_ids ?? []).length || 0)) {
          isGameCompleteRef.current = true
          setIsGameComplete(true)
        }
      }

      roomRef.current = r
      setRoom(r)
      setLocalRound(userStartRound)
      localRoundRef.current = userStartRound
      if (r.status === 'active' || (r.mode === 'async' && r.status === 'revealed')) {
        // Sync: use server timestamp so all clients share the same countdown.
        // Async: start fresh from now — round_started_at is set at room creation and would be stale.
        // Also start timer for async+revealed so late-joining players can still play.
        const timerStart = r.mode === 'sync' && r.round_started_at
          ? r.round_started_at
          : new Date().toISOString()
        startTimer(timerStart)
      }
      // Auto-join async rooms — no lobby gate needed (also covers revealed rooms for late joiners)
      if (r.mode === 'async' && (r.status === 'active' || r.status === 'revealed')) {
        await supabase.from('room_members').upsert(
          { room_id: id, user_id: user!.id },
          { onConflict: 'room_id,user_id', ignoreDuplicates: true }
        )
      }
      await loadMembers(supabase)
      if (r.status === 'revealed') await loadSubmissions(supabase)

      if (cancelled) return

      channel = supabase
        .channel(`room:${id}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${id}` }, (payload) => {
          const updated = payload.new as Room
          roomRef.current = updated
          setRoom(updated)
          if (updated.mode === 'sync' && updated.status === 'active' && updated.current_round > localRoundRef.current && updated.round_started_at) {
            localRoundRef.current = updated.current_round
            setLocalRound(updated.current_round)
            roundResultRef.current = null
            setRoundResult(null)
            setAnswer('')
            answerRef.current = ''
            submittingRef.current = false
            setSubmitting(false)
            startTimer(updated.round_started_at)
          }
          if (updated.status === 'revealed') {
            if (timerRef.current) clearInterval(timerRef.current)
            loadSubmissions(supabase)
          }
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${id}` }, () => {
          loadMembers(supabase)
        })
        // Refresh round leaderboard and game-complete leaderboard on new submissions
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'submissions', filter: `room_id=eq.${id}` }, (payload) => {
          const newSub = payload.new as any
          if (roundResultRef.current && newSub.round === localRoundRef.current) {
            loadRoundLeaderboard(localRoundRef.current)
          }
          if (isGameCompleteRef.current) loadCompletedPlayers()
        })
        .subscribe()
    }

    setup()

    return () => {
      cancelled = true
      channel?.unsubscribe()
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [id, startTimer, loadCompletedPlayers, loadRoundLeaderboard])

  async function loadMembers(supabase: ReturnType<typeof createClient>) {
    const { data } = await supabase
      .from('room_members')
      .select('user_id, status, users(nickname)')
      .eq('room_id', id)
    setMembers((data ?? []) as unknown as RoomMember[])
  }

  async function loadSubmissions(supabase: ReturnType<typeof createClient>) {
    const { data } = await supabase
      .from('submissions')
      .select('*, users(nickname)')
      .eq('room_id', id)
      .order('round', { ascending: true })
      .order('score', { ascending: false })
    setSubmissions((data ?? []).map((s: any) => ({ ...s, nickname: s.users?.nickname ?? '?' })))
  }

  async function handleJoin() {
    const supabase = createClient()
    await supabase.from('room_members').upsert(
      { room_id: id, user_id: user!.id },
      { onConflict: 'room_id,user_id', ignoreDuplicates: true }
    )
    await loadMembers(supabase)
  }

  async function handleStart() {
    const supabase = createClient()
    const now = new Date().toISOString()
    await supabase
      .from('rooms')
      .update({ status: 'active', started_at: now, round_started_at: now })
      .eq('id', id)
  }

  async function handleSubmit() {
    if (!answerRef.current.trim() || submittingRef.current || roundResultRef.current) return
    submittingRef.current = true
    setSubmitting(true)
    setNoMatchText(null)

    const res = await fetch('/api/room/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        roomId: id,
        userId: user!.id,
        answer: answerRef.current.trim(),
        round: localRoundRef.current,
        timeMsElapsed: (ROUND_SECONDS - secondsLeft) * 1000,
      }),
    })
    const data = await res.json()

    if (data.matched) {
      // Accepted by Krillion — lock in immediately
      if (timerRef.current) clearInterval(timerRef.current)
      roundResultRef.current = data
      setRoundResult(data)
      setMyTotalScore((prev) => prev + (data.score ?? 0))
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
      answerRef.current = ''
      submittingRef.current = false
      setSubmitting(false)
      const now = new Date().toISOString()
      startTimer(now)
      setIsTransitioning(false)
      setJustEnteredRound(true)
      setTimeout(() => { setJustEnteredRound(false); inputRef.current?.focus() }, 350)
    }, 350)
  }

  const myMembership = members.find((m) => m.user_id === user?.id)
  const isHost = room?.host_id === user?.id
  const totalRounds = room?.prompt_ids?.length ?? 7
  const currentPromptId = room?.prompt_ids?.[localRound - 1] ?? null
  const currentPromptText = currentPromptId ? (promptTexts[currentPromptId] ?? '') : ''
  const isLastRound = localRound >= totalRounds

  if (!room) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    )
  }

  // ── LOBBY ──────────────────────────────────────────────────────────────────
  if (room.status === 'lobby') {
    return (
      <main className="min-h-screen p-6 max-w-md mx-auto flex flex-col">
        <div className="mb-8">
          <h1 className="kp-cyan text-4xl tracking-widest uppercase"
            style={{ textShadow: '0 0 20px #4de3ff4d' }}>
            LOBBY
          </h1>
          <p className="kp-drift tracking-wider uppercase text-lg mt-1">
            {room.mode} · {totalRounds} PROMPTS · {ROUND_SECONDS}S EACH
          </p>
        </div>

        <div className="kp-panel p-5 mb-6">
          <p className="kp-drift uppercase tracking-widest text-base mb-4">PLAYERS</p>
          <div className="flex flex-col gap-3">
            {members.map((m) => (
              <div key={m.user_id} className="flex items-center gap-3">
                <div style={{ width: '8px', height: '8px', background: '#4de3ff', boxShadow: '0 0 6px #4de3ff' }} />
                <span className="uppercase tracking-wider text-xl">{m.users.nickname}</span>
                {m.user_id === room.host_id && (
                  <span className="kp-drift text-base">HOST</span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {!myMembership && (
            <button className="kp-btn-cyan" onClick={handleJoin}>JOIN ROOM</button>
          )}
          {isHost && (
            <button className="kp-btn-pink" onClick={handleStart}>START GAME</button>
          )}
        </div>

        {room.mode === 'async' && room.deadline && (
          <p className="kp-drift uppercase tracking-wider text-base text-center mt-6">
            DEADLINE: {new Date(room.deadline).toLocaleString().toUpperCase()}
          </p>
        )}
      </main>
    )
  }

  // ── ASYNC POST-GAME ────────────────────────────────────────────────────────
  // Must be checked before the revealed fallthrough — a late joiner finishing a
  // revealed room would otherwise land on the sync results screen.
  if (room.mode === 'async' && isGameComplete) {
      return (
        <main className="min-h-screen p-6 max-w-md mx-auto">
          <div className="mb-6">
            <h1 className="kp-pink text-4xl tracking-widest uppercase"
              style={{ textShadow: '0 0 20px #ff5d8f4d' }}>
              DIVE COMPLETE
            </h1>
            <p className="kp-drift tracking-wider uppercase text-lg mt-1">
              YOUR SCORE: <span className="kp-pink">{myTotalScore} PTS</span>
            </p>
          </div>

          {/* Prompt score icons — one per round */}
          {postgameData.length > 0 && (
            <div className="mb-6" style={{ background: '#101d33', boxShadow: '0 0 0 1px #1b3050', padding: '16px' }}>
              <p className="kp-drift uppercase tracking-widest text-base mb-4">YOUR DIVE</p>
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                {postgameData.map((item) => {
                  const pts = item.userScore != null ? (TIER_POINTS[item.userScore] ?? item.userScore) : null
                  return (
                    <div key={item.round} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                      <span style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '12px', color: '#7d93b8', letterSpacing: '0.08em' }}>
                        {item.round}
                      </span>
                      {pts != null ? (
                        <TierBadge score={pts} size={0.9} iconOnly />
                      ) : (
                        <div style={{ width: '24px', height: '24px', background: '#1b3050', opacity: 0.4 }} />
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Per-round breakdown */}
          <div className="mb-6">
            <p className="kp-drift uppercase tracking-widest text-base mb-3">YOUR DIVE</p>
            {postgameData.length === 0 ? (
              <p className="kp-drift uppercase tracking-wider text-base">LOADING...</p>
            ) : postgameData.map((item) => {
              const tierPts = TIER_POINTS[item.userScore ?? 0] ?? 0
              const tierLabel = TIER_LABELS[item.userScore ?? 0] ?? ''
              const tierColor = TIER_COLORS[tierPts] ?? '#7d93b8'
              const sq = answerSearch[item.round] ?? ''
              const filteredAnswers = item.answers.filter(a =>
                !sq || a.name.toLowerCase().includes(sq.toLowerCase())
              )
              const byTier: Record<number, Answer[]> = {}
              TIER_ORDER.forEach(t => { byTier[t] = [] })
              filteredAnswers.forEach(a => { if (byTier[a.score]) byTier[a.score].push(a) })

              return (
                <div key={item.round} style={{ background: '#101d33', boxShadow: '0 0 0 1px #1b3050', marginBottom: '8px' }}>
                  <button
                    onClick={() => setPostgameData(prev => prev.map(r => r.round === item.round ? { ...r, expanded: !r.expanded } : r))}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '10px 14px', background: 'none', border: 'none', cursor: 'pointer',
                      fontFamily: 'var(--font-vt323), monospace',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px', flex: 1, minWidth: 0, paddingRight: '8px' }}>
                      <span style={{ fontSize: '13px', color: '#7d93b8', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
                        PROMPT {item.round}
                      </span>
                      <span style={{ fontSize: '17px', color: '#e8f1ff', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>
                        {item.promptText}
                      </span>
                      {item.userAnswer && (
                        <span style={{ fontSize: '14px', color: '#4de3ff', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                          → {item.userAnswer}
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '1px', flexShrink: 0 }}>
                      {item.userScore ? (
                        <>
                          <span style={{ fontSize: '22px', color: tierColor, textShadow: `0 0 10px ${tierColor}80`, letterSpacing: '0.04em' }}>
                            +{tierPts}
                          </span>
                          <span style={{ fontSize: '12px', color: `${tierColor}cc`, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                            {tierLabel}
                          </span>
                        </>
                      ) : (
                        <span style={{ fontSize: '18px', color: '#1b3050' }}>—</span>
                      )}
                      <span style={{ fontSize: '14px', color: item.expanded ? '#4de3ff' : '#7d93b8', marginTop: '4px' }}>
                        {item.expanded ? '▲' : '▼'}
                      </span>
                    </div>
                  </button>

                  {item.expanded && (
                    <div style={{ borderTop: '1px solid #1b3050', padding: '12px 14px' }}>
                      <input
                        className="kp-input"
                        placeholder="SEARCH ANSWERS..."
                        value={sq}
                        onChange={(e) => setAnswerSearch(prev => ({ ...prev, [item.round]: e.target.value }))}
                        style={{ marginBottom: '12px', fontSize: '16px' }}
                      />
                      {item.answers.length === 0 ? (
                        <p style={{ color: '#7d93b8', fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                          ANSWER BANK UNAVAILABLE
                        </p>
                      ) : TIER_ORDER.map(tier => {
                        const tierAnswers = byTier[tier]
                        if (!tierAnswers || tierAnswers.length === 0) return null
                        return (
                          <div key={tier} style={{ marginBottom: '12px' }}>
                            <p style={{
                              fontFamily: 'var(--font-vt323), monospace',
                              fontSize: '13px',
                              color: '#7d93b8',
                              letterSpacing: '0.1em',
                              textTransform: 'uppercase',
                              marginBottom: '6px',
                              borderBottom: '1px solid #1b3050',
                              paddingBottom: '4px',
                            }}>
                              {TIER_LABELS[tier]} — +{TIER_POINTS[tier]} PTS
                            </p>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                              {tierAnswers.map(a => {
                                const isMyAnswer = a.name.toLowerCase() === item.userAnswer?.toLowerCase()
                                return (
                                  <span key={a.name} style={{
                                    fontFamily: 'var(--font-vt323), monospace',
                                    fontSize: '14px',
                                    letterSpacing: '0.03em',
                                    textTransform: 'uppercase',
                                    padding: '2px 7px',
                                    background: isMyAnswer ? '#0d2a2a' : '#0b1526',
                                    color: isMyAnswer ? '#4de3ff' : '#7d93b8',
                                    boxShadow: isMyAnswer ? '0 0 0 1px #4de3ff40' : '0 0 0 1px #1b3050',
                                  }}>
                                    {a.name}
                                  </span>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Pod leaderboard */}
          <div className="mb-8">
            <p className="kp-drift uppercase tracking-widest text-base mb-3">
              {completedLeaderboard.length > 0 ? 'POD LEADERBOARD' : 'WAITING FOR OTHERS...'}
            </p>
            {completedLeaderboard.length > 0 ? (
              <div className="flex flex-col gap-2">
                {completedLeaderboard.map(({ nickname, total }, i) => (
                  <div
                    key={nickname}
                    className="flex items-center justify-between px-4 py-3"
                    style={{
                      background: '#101d33',
                      boxShadow: nickname === user?.nickname
                        ? '0 0 0 1px #4de3ff60, inset 0 0 10px #4de3ff10'
                        : '0 0 0 1px #1b3050',
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <span className="kp-drift text-xl" style={{ minWidth: '20px' }}>{i + 1}</span>
                      <span className="uppercase tracking-wider text-xl">{nickname}</span>
                    </div>
                    <span className="kp-pink text-2xl">{total} PTS</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="kp-drift uppercase tracking-wider text-lg">
                YOU'RE THE FIRST TO FINISH!
              </p>
            )}
          </div>

          <button
            className="kp-btn-cyan"
            onClick={() => {
              // Full navigation to guarantee group page remounts and re-fetches data
              if (groupCode) window.location.href = `/group/${groupCode}`
              else router.back()
            }}
          >
            BACK TO GROUP
          </button>
        </main>
      )
  }

  // ── ACTIVE GAME ────────────────────────────────────────────────────────────
  if (room.status === 'active' || (room.mode === 'async' && !isGameComplete)) {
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
              currentPromptText ? (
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
            ) : (
              <>
                {roundResult.matched ? (
                  <div style={{ background: '#0b1526e8', boxShadow: `0 0 0 2px ${tierColor}50, 0 8px 40px #000c`, padding: '20px 18px 16px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px' }}>
                      <TierBadge score={roundScore} size={2.5} iconOnly />
                    </div>
                    <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '52px', color: tierColor, textShadow: `0 0 24px ${tierColor}70`, letterSpacing: '0.08em', lineHeight: 1, marginBottom: '8px' }}>
                      {tierLabel}
                    </div>
                    <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '22px', color: '#e8f1ff', letterSpacing: '0.03em', marginBottom: '8px' }}>
                      "{roundResult.matchedAnswer}"
                    </div>
                    <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '18px', color: tierColor, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '6px' }}>
                      +{tierPts} PTS · sink {tierPts * 10}m
                    </div>
                    <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', color: '#7d93b8', letterSpacing: '0.04em' }}>
                      {tierFlavor}
                    </div>
                  </div>
                ) : (
                  <div style={{ background: '#0b1526e8', boxShadow: '0 0 0 1px #1b3050, 0 8px 40px #000c', padding: '24px 18px', textAlign: 'center' }}>
                    <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '36px', color: '#7d93b8', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '6px' }}>
                      {!answer.trim() ? "TIME'S UP" : 'NO MATCH'}
                    </div>
                    <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', color: '#1b3050', letterSpacing: '0.04em' }}>
                      0 pts · 0m depth
                    </div>
                  </div>
                )}

                {roundLeaderboard.length > 0 && (
                  <div style={{ background: '#080f1e', boxShadow: '0 0 0 1px #1b3050' }}>
                    <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '12px', color: '#7d93b8', letterSpacing: '0.12em', textTransform: 'uppercase', padding: '6px 12px 4px', borderBottom: '1px solid #1b3050' }}>
                      THIS STAGE
                    </div>
                    {roundLeaderboard.map((entry, i) => {
                      const ec = entry.score != null ? (TIER_COLORS[entry.score] ?? '#7d93b8') : '#1b3050'
                      return (
                        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 12px 4px', borderBottom: i < roundLeaderboard.length - 1 ? '1px solid #1b3050' : 'none' }}>
                          <div style={{ display: 'flex', gap: '8px', alignItems: 'baseline', minWidth: 0 }}>
                            <span style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '15px', color: '#7d93b8', flexShrink: 0 }}>{entry.nickname.toUpperCase()}</span>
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

          <DepthRuler depthM={currentDepthM} maxDepthM={totalRounds * 1000} />
        </div>

        {/* Bottom dock */}
        <div style={{
          position: 'sticky', bottom: 0, zIndex: 10,
          padding: '10px 14px',
          paddingBottom: 'max(14px, env(safe-area-inset-bottom))',
          background: '#050a14cc',
          backdropFilter: 'blur(8px)',
          borderTop: '1px solid #1b3050',
          boxShadow: '0 -4px 20px #000c',
        }}>
          {!alreadySubmitted ? (
            fuzzyPending ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontFamily: 'var(--font-vt323), monospace', fontSize: '20px', color: '#e8f1ff', letterSpacing: '0.06em', textTransform: 'uppercase', textAlign: 'center' }}>
                  DID YOU MEAN "{fuzzyPending.matchedAnswer.toUpperCase()}"?
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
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
                        const res = await fetch('/api/room/submit', {
                          method: 'POST',
                          headers: { 'content-type': 'application/json' },
                          body: JSON.stringify({
                            roomId: id,
                            userId: user!.id,
                            answer: corrected,
                            round: localRoundRef.current,
                            timeMsElapsed: (ROUND_SECONDS - secondsLeft) * 1000,
                          }),
                        })
                        const data = await res.json()
                        if (data.matched) {
                          if (timerRef.current) clearInterval(timerRef.current)
                          roundResultRef.current = data
                          setRoundResult(data)
                          setMyTotalScore((prev) => prev + (data.score ?? 0))
                          loadRoundLeaderboard(localRoundRef.current)
                        }
                      } finally {
                        setSubmitting(false)
                        submittingRef.current = false
                      }
                    }}
                  >
                    YES
                  </button>
                  <button
                    style={{ flex: 1, fontFamily: 'var(--font-vt323), monospace', fontSize: '22px', letterSpacing: '0.08em', textTransform: 'uppercase', background: 'transparent', border: '2px solid #ff5d8f', color: '#ff5d8f', cursor: 'pointer', padding: '10px' }}
                    onClick={() => { setFuzzyPending(null); setSubmitting(false); submittingRef.current = false }}
                  >
                    NO, RETRY
                  </button>
                </div>
              </div>
            ) : (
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
            )
          ) : !isLastRound ? (
            <button className="kp-btn-cyan" autoFocus onClick={handleNext}>
              ▼ DESCEND ▼
            </button>
          ) : (
            <div style={{ textAlign: 'center', padding: '8px 0' }}>
              <p className="kp-drift uppercase tracking-wider text-lg">
                {room.mode === 'sync' ? 'WAITING FOR OTHERS...' : 'LOADING RESULTS...'}
              </p>
            </div>
          )}
        </div>
      </main>
    )
  }

  // ── REVEALED (sync mode full results) ─────────────────────────────────────
  const rounds = Array.from({ length: totalRounds }, (_, i) => i + 1)
  const userTotals: Record<string, { nickname: string; total: number }> = {}
  submissions.forEach((s) => {
    if (!userTotals[s.user_id]) userTotals[s.user_id] = { nickname: s.nickname, total: 0 }
    userTotals[s.user_id].total += TIER_POINTS[s.score ?? 0] ?? (s.score ?? 0)
  })
  const leaderboard = Object.entries(userTotals).sort(([, a], [, b]) => b.total - a.total)

  return (
    <main className="min-h-screen p-6 max-w-md mx-auto">
      <div className="mb-8">
        <h1 className="kp-pink text-5xl tracking-widest uppercase"
          style={{ textShadow: '0 0 20px #ff5d8f4d' }}>
          RESULTS
        </h1>
      </div>

      <div className="flex flex-col gap-2 mb-10">
        {leaderboard.map(([uid, { nickname, total }], i) => (
          <div
            key={uid}
            className="flex items-center justify-between px-4 py-3"
            style={{
              background: '#101d33',
              boxShadow: uid === user?.id
                ? '0 0 0 1px #4de3ff60, inset 0 0 10px #4de3ff10'
                : '0 0 0 1px #1b3050',
            }}
          >
            <div className="flex items-center gap-3">
              <span className="kp-drift text-xl" style={{ minWidth: '20px' }}>{i + 1}</span>
              <span className="uppercase tracking-wider text-xl">{nickname}</span>
            </div>
            <span className="kp-pink text-2xl">{total} PTS</span>
          </div>
        ))}
      </div>

      {rounds.map((r) => {
        const promptId = room.prompt_ids?.[r - 1]
        const promptText = promptId ? promptTexts[promptId] : ''
        const roundSubs = submissions
          .filter((s) => (s as any).round === r)
          .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
        return (
          <div key={r} className="mb-6">
            <p className="kp-drift uppercase tracking-widest text-base mb-1">PROMPT {r}</p>
            <p className="uppercase tracking-wider text-lg mb-3" style={{ color: '#7d93b8' }}>
              {promptText}
            </p>
            <div className="flex flex-col gap-1">
              {roundSubs.map((s) => (
                <div
                  key={s.id}
                  className="flex justify-between items-center px-3 py-2"
                  style={{
                    background: '#0b1526',
                    boxShadow: s.user_id === user?.id
                      ? '0 0 0 1px #4de3ff40'
                      : '0 0 0 1px #1b3050',
                  }}
                >
                  <div>
                    <span className="uppercase tracking-wider text-lg mr-3">{s.nickname}</span>
                    <span className="kp-drift text-lg">
                      {s.matched_answer ? s.matched_answer.toUpperCase() : `(${s.raw_answer})`}
                    </span>
                  </div>
                  {s.score ? (
                    <TierBadge score={s.score} size={0.75} />
                  ) : (
                    <span className="kp-drift text-lg">—</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )
      })}

      <button
        className="kp-btn-cyan"
        onClick={() => groupCode ? router.push(`/group/${groupCode}`) : router.back()}
        style={{ marginTop: '16px' }}
      >
        BACK TO GROUP
      </button>
    </main>
  )
}

export default function RoomPage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    }>
      <RoomPageInner />
    </Suspense>
  )
}
