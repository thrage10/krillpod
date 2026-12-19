'use client'

import { Suspense } from 'react'
import { useEffect, useState, useRef, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser } from '@/lib/identity'
import type { Room, Submission } from '@/lib/types'
import { TIER_LABELS, TIER_POINTS } from '@/lib/types'

const ROUND_SECONDS = 20

type RoomMember = { user_id: string; status: string; users: { nickname: string } }
type RoundResult = { matched: boolean; matchedAnswer: string | null; score: number | null; exact: boolean | null }

function CountdownRing({ secondsLeft, total }: { secondsLeft: number; total: number }) {
  const r = 28
  const circ = 2 * Math.PI * r
  const dash = Math.max(0, secondsLeft / total) * circ
  const urgent = secondsLeft <= 5
  return (
    <div className="relative w-16 h-16 flex items-center justify-center">
      <svg className="absolute inset-0 -rotate-90" width="64" height="64">
        <circle cx="32" cy="32" r={r} fill="none" stroke="#27272a" strokeWidth="4" />
        <circle
          cx="32" cy="32" r={r} fill="none"
          stroke={urgent ? '#ef4444' : '#6366f1'}
          strokeWidth="4"
          strokeDasharray={`${dash} ${circ}`}
          strokeLinecap="round"
          style={{ transition: 'stroke-dasharray 0.25s linear, stroke 0.3s' }}
        />
      </svg>
      <span className={`text-lg font-bold tabular-nums ${urgent ? 'text-red-400' : 'text-white'}`}>
        {secondsLeft}
      </span>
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

  // Refs so timer callback always has fresh values without re-subscribing
  const answerRef = useRef('')
  const submittingRef = useRef(false)
  const roundResultRef = useRef<RoundResult | null>(null)
  const localRoundRef = useRef(1)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const startTimer = useCallback((roundStartedAt: string) => {
    if (timerRef.current) clearInterval(timerRef.current)

    function tick() {
      const elapsed = (Date.now() - new Date(roundStartedAt).getTime()) / 1000
      const remaining = Math.max(0, Math.ceil(ROUND_SECONDS - elapsed))
      setSecondsLeft(remaining)

      if (remaining === 0) {
        clearInterval(timerRef.current!)
        // Auto-submit if not already submitted
        if (!roundResultRef.current && !submittingRef.current) {
          autoSubmit()
        }
      }
    }

    timerRef.current = setInterval(tick, 250)
    tick()
  }, [])

  const autoSubmit = useCallback(async () => {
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
        timeMsElapsed: ROUND_SECONDS * 1000,
      }),
    })
    const data = await res.json()
    roundResultRef.current = data
    setRoundResult(data)
    setSubmitting(false)
    submittingRef.current = false
  }, [id, user])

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

      setRoom(r)
      setLocalRound(r.current_round ?? 1)
      localRoundRef.current = r.current_round ?? 1
      if (r.status === 'active' && r.round_started_at) startTimer(r.round_started_at)
      await loadMembers(supabase)
      if (r.status === 'revealed') await loadSubmissions(supabase)

      if (cancelled) return

      channel = supabase
        .channel(`room:${id}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${id}` }, (payload) => {
          const updated = payload.new as Room
          setRoom(updated)
          // In sync mode only: server advancing the round moves everyone together.
          // In async mode the player controls their own pace via the "next prompt" button.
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
        .subscribe()
    }

    setup()

    return () => {
      cancelled = true
      channel?.unsubscribe()
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [id, startTimer])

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
    if (timerRef.current) clearInterval(timerRef.current)
    submittingRef.current = true
    setSubmitting(true)

    const res = await fetch('/api/room/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        roomId: id,
        userId: user!.id,
        answer: answerRef.current.trim(),
        timeMsElapsed: (ROUND_SECONDS - secondsLeft) * 1000,
      }),
    })
    const data = await res.json()
    roundResultRef.current = data
    setRoundResult(data)
    setSubmitting(false)
    submittingRef.current = false
  }

  function handleNext() {
    const next = localRound + 1
    localRoundRef.current = next
    setLocalRound(next)
    roundResultRef.current = null
    setRoundResult(null)
    setAnswer('')
    answerRef.current = ''
    submittingRef.current = false
    setSubmitting(false)
    const now = new Date().toISOString()
    startTimer(now)
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const myMembership = members.find((m) => m.user_id === user?.id)
  const isHost = room?.host_id === user?.id
  const totalRounds = room?.prompt_ids?.length ?? 7
  const currentPromptId = room?.prompt_ids?.[localRound - 1] ?? null
  const currentPromptText = currentPromptId ? (promptTexts[currentPromptId] ?? '') : ''
  const isLastRound = localRound >= totalRounds

  if (!room) {
    return (
      <main className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
        <p className="text-zinc-500">loading...</p>
      </main>
    )
  }

  // LOBBY
  if (room.status === 'lobby') {
    return (
      <main className="min-h-screen bg-zinc-950 text-white p-6 max-w-md mx-auto">
        <h1 className="text-2xl font-bold mb-1">lobby</h1>
        <p className="text-zinc-500 text-sm mb-6">{room.mode} · {totalRounds} prompts · {ROUND_SECONDS}s each</p>
        <div className="bg-zinc-900 rounded-2xl p-4 mb-6">
          <p className="text-zinc-500 text-xs uppercase tracking-wider mb-3">waiting for</p>
          <div className="space-y-2">
            {members.map((m) => (
              <div key={m.user_id} className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-green-400" />
                <span>{m.users.nickname}</span>
                {m.user_id === room.host_id && <span className="text-xs text-zinc-500">host</span>}
              </div>
            ))}
          </div>
        </div>
        {!myMembership && (
          <button onClick={handleJoin} className="w-full bg-indigo-600 hover:bg-indigo-500 rounded-xl py-3 font-semibold mb-3 transition-colors">
            join room
          </button>
        )}
        {isHost && (
          <button onClick={handleStart} className="w-full bg-green-600 hover:bg-green-500 rounded-xl py-3 font-semibold transition-colors">
            start game
          </button>
        )}
        {room.mode === 'async' && room.deadline && (
          <p className="text-zinc-500 text-xs text-center mt-4">
            answers revealed {new Date(room.deadline).toLocaleString()}
          </p>
        )}
      </main>
    )
  }

  // ACTIVE GAME
  if (room.status === 'active') {
    const alreadySubmitted = !!roundResult

    return (
      <main className="min-h-screen bg-zinc-950 text-white p-6 max-w-md mx-auto flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <p className="text-zinc-500 text-xs uppercase tracking-wider">prompt {localRound} of {totalRounds}</p>
            <div className="flex gap-1 mt-1.5">
              {Array.from({ length: totalRounds }, (_, i) => (
                <div key={i} className={`h-1 w-5 rounded-full ${i < localRound ? 'bg-indigo-500' : 'bg-zinc-700'}`} />
              ))}
            </div>
          </div>
          {!alreadySubmitted && <CountdownRing secondsLeft={secondsLeft} total={ROUND_SECONDS} />}
        </div>

        {/* Prompt */}
        <div className="mb-8">
          {currentPromptText ? (
            <h2 className="text-2xl font-bold leading-snug">{currentPromptText}</h2>
          ) : (
            <div className="h-8 w-3/4 bg-zinc-800 rounded animate-pulse" />
          )}
        </div>

        {/* Input or result */}
        {!alreadySubmitted ? (
          <div className="space-y-3">
            <input
              ref={inputRef}
              className="w-full bg-zinc-800 rounded-xl px-4 py-4 text-white text-lg placeholder-zinc-600 outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="your answer..."
              value={answer}
              onChange={(e) => { setAnswer(e.target.value); answerRef.current = e.target.value }}
              onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
              disabled={submitting}
              autoFocus
            />
            <button
              onClick={handleSubmit}
              disabled={!answer.trim() || submitting}
              className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 rounded-xl py-3 font-semibold transition-colors"
            >
              {submitting ? 'checking...' : 'submit'}
            </button>
          </div>
        ) : (
          <div className={`rounded-2xl p-5 ${roundResult.matched ? 'bg-green-900/40 border border-green-700' : 'bg-zinc-800/60 border border-zinc-700'}`}>
            {roundResult.matched ? (
              <>
                <p className="text-green-400 font-bold text-xl mb-1">{roundResult.matchedAnswer}</p>
                <p className="text-green-300 text-sm mb-1">
                  {TIER_LABELS[roundResult.score ?? 0]} +{TIER_POINTS[roundResult.score ?? 0] ?? roundResult.score}
                </p>
                {!roundResult.exact && (
                  <p className="text-zinc-400 text-xs">matched "{answer}" via fuzzy</p>
                )}
              </>
            ) : answer === '—' ? (
              <p className="text-zinc-400 font-semibold">time's up — no answer</p>
            ) : (
              <p className="text-zinc-400 font-semibold">no match for "{answer}"</p>
            )}
            {!isLastRound ? (
              <button
                onClick={handleNext}
                className="mt-4 w-full bg-indigo-600 hover:bg-indigo-500 rounded-xl py-2.5 font-semibold text-sm transition-colors"
              >
                next prompt →
              </button>
            ) : (
              <p className="text-zinc-500 text-xs mt-3">waiting for results...</p>
            )}
          </div>
        )}

        {/* Players */}
        <div className="mt-auto pt-8">
          <div className="flex flex-wrap gap-2">
            {members.map((m) => (
              <div key={m.user_id} className="px-3 py-1.5 rounded-full text-sm bg-zinc-800 text-zinc-400">
                {m.users.nickname}
              </div>
            ))}
          </div>
        </div>
      </main>
    )
  }

  // REVEALED
  const rounds = Array.from({ length: totalRounds }, (_, i) => i + 1)
  const userTotals: Record<string, { nickname: string; total: number }> = {}
  submissions.forEach((s) => {
    if (!userTotals[s.user_id]) userTotals[s.user_id] = { nickname: s.nickname, total: 0 }
    userTotals[s.user_id].total += TIER_POINTS[s.score ?? 0] ?? (s.score ?? 0)
  })
  const leaderboard = Object.entries(userTotals).sort(([, a], [, b]) => b.total - a.total)

  return (
    <main className="min-h-screen bg-zinc-950 text-white p-6 max-w-md mx-auto">
      <h1 className="text-2xl font-bold mb-6">results</h1>

      <div className="space-y-2 mb-8">
        {leaderboard.map(([uid, { nickname, total }], i) => (
          <div key={uid} className={`bg-zinc-900 rounded-2xl px-4 py-3 flex items-center justify-between ${uid === user?.id ? 'ring-1 ring-indigo-500' : ''}`}>
            <div className="flex items-center gap-3">
              <span className="text-zinc-500 w-5 text-sm">{i + 1}</span>
              <span className="font-medium">{nickname}</span>
            </div>
            <span className="text-lg font-bold text-indigo-400">{total} pts</span>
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
            <p className="text-zinc-500 text-xs uppercase tracking-wider mb-1">prompt {r}</p>
            <p className="text-sm text-zinc-300 mb-2">{promptText}</p>
            <div className="space-y-1.5">
              {roundSubs.map((s) => (
                <div key={s.id} className={`flex justify-between items-center px-3 py-2 rounded-xl bg-zinc-900 text-sm ${s.user_id === user?.id ? 'ring-1 ring-indigo-500/50' : ''}`}>
                  <div>
                    <span className="font-medium mr-2">{s.nickname}</span>
                    <span className="text-zinc-500">{s.matched_answer ?? <span className="text-zinc-600">— ({s.raw_answer})</span>}</span>
                  </div>
                  <span className="text-indigo-400 font-semibold text-xs">
                    {s.score ? `${TIER_LABELS[s.score]} +${TIER_POINTS[s.score] ?? s.score}` : '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )
      })}

      <button onClick={() => groupCode ? router.push(`/group/${groupCode}`) : router.back()} className="w-full mt-4 bg-zinc-800 hover:bg-zinc-700 rounded-xl py-3 font-semibold transition-colors">
        back to group
      </button>
    </main>
  )
}

export default function RoomPage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
        <p className="text-zinc-500">loading...</p>
      </main>
    }>
      <RoomPageInner />
    </Suspense>
  )
}
