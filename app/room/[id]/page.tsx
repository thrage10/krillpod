'use client'

import { Suspense } from 'react'
import { useEffect, useState, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser } from '@/lib/identity'
import type { Room, Submission } from '@/lib/types'
import { TIER_LABELS } from '@/lib/types'

type RoomMember = { user_id: string; status: string; users: { nickname: string } }
type RoundResult = { matched: boolean; matchedAnswer: string | null; score: number | null; exact: boolean | null }

function RoomPageInner() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const user = getLocalUser()

  const [room, setRoom] = useState<Room | null>(null)
  const [promptTexts, setPromptTexts] = useState<Record<string, string>>({}) // promptId → text
  const [members, setMembers] = useState<RoomMember[]>([])
  const [submissions, setSubmissions] = useState<(Submission & { nickname: string })[]>([])
  const [answer, setAnswer] = useState('')
  const [roundResult, setRoundResult] = useState<RoundResult | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [startTime, setStartTime] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!user) { router.push('/'); return }

    const supabase = createClient()
    let channel: ReturnType<typeof supabase.channel> | null = null

    async function setup() {
      const { data: r } = await supabase
        .from('rooms')
        .select('*, prompts:prompt_ids')
        .eq('id', id)
        .single()

      if (!r) { router.push('/'); return }

      // Load prompt texts for all rounds
      if (r.prompt_ids?.length) {
        const { data: ps } = await supabase
          .from('prompts')
          .select('id, prompt_text')
          .in('id', r.prompt_ids)
        const map: Record<string, string> = {}
        ps?.forEach((p: { id: string; prompt_text: string }) => { map[p.id] = p.prompt_text })
        setPromptTexts(map)
      }

      setRoom(r)
      if (r.status === 'active') setStartTime(Date.now())
      await loadMembers(supabase)
      if (r.status === 'revealed') await loadSubmissions(supabase)

      // Set up realtime — all .on() calls must come before .subscribe()
      channel = supabase
        .channel(`room:${id}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${id}` }, (payload) => {
          const updated = payload.new as Room
          setRoom(updated)
          // New round started — clear the previous answer/result so the input reappears
          setRoundResult(null)
          setAnswer('')
          if (updated.status === 'active') setStartTime(Date.now())
          if (updated.status === 'revealed') loadSubmissions(supabase)
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${id}` }, () => {
          loadMembers(supabase)
        })
        .subscribe()
    }

    setup()

    return () => {
      channel?.unsubscribe()
    }
  }, [id])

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
    await supabase
      .from('rooms')
      .update({ status: 'active', started_at: new Date().toISOString() })
      .eq('id', id)
  }

  async function handleSubmit() {
    if (!answer.trim() || submitting) return
    setSubmitting(true)
    const timeMsElapsed = startTime ? Date.now() - startTime : null

    const res = await fetch('/api/room/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ roomId: id, userId: user!.id, answer: answer.trim(), timeMsElapsed }),
    })

    const data = await res.json()
    setRoundResult(data)
    setSubmitting(false)
  }

  const myMembership = members.find((m) => m.user_id === user?.id)
  const isHost = room?.host_id === user?.id
  const totalRounds = room?.prompt_ids?.length ?? 7
  const currentRound: number = (room as any)?.current_round ?? 1
  const currentPromptId = room?.prompt_ids?.[currentRound - 1] ?? null
  const currentPromptText = currentPromptId ? (promptTexts[currentPromptId] ?? '') : ''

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
        <p className="text-zinc-500 text-sm mb-6">{room.mode} · {totalRounds} prompts</p>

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
        <div className="flex items-center justify-between mb-6">
          <span className="text-zinc-500 text-xs uppercase tracking-wider">
            prompt {currentRound} of {totalRounds}
          </span>
          <div className="flex gap-1">
            {Array.from({ length: totalRounds }, (_, i) => (
              <div
                key={i}
                className={`h-1.5 w-5 rounded-full ${i < currentRound ? 'bg-indigo-500' : 'bg-zinc-700'}`}
              />
            ))}
          </div>
        </div>

        <div className="mb-8">
          <h2 className="text-2xl font-bold leading-snug">{currentPromptText}</h2>
        </div>

        {!alreadySubmitted ? (
          <div className="space-y-3">
            <input
              ref={inputRef}
              className="w-full bg-zinc-800 rounded-xl px-4 py-4 text-white text-lg placeholder-zinc-600 outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="your answer..."
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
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
          <div className={`rounded-2xl p-5 ${roundResult.matched ? 'bg-green-900/40 border border-green-700' : 'bg-red-900/30 border border-red-800'}`}>
            {roundResult.matched ? (
              <>
                <p className="text-green-400 font-bold text-xl mb-1">
                  {roundResult.matchedAnswer}
                </p>
                <p className="text-green-300 text-sm mb-1">
                  {TIER_LABELS[roundResult.score ?? 0] ?? roundResult.score} +{roundResult.score}
                </p>
                {!roundResult.exact && (
                  <p className="text-zinc-400 text-xs">matched "{answer}" via fuzzy</p>
                )}
              </>
            ) : (
              <p className="text-red-400 font-semibold">no match for "{answer}"</p>
            )}
            <p className="text-zinc-500 text-xs mt-3">
              {currentRound < totalRounds ? 'waiting for next prompt...' : 'waiting for results...'}
            </p>
          </div>
        )}

        <div className="mt-auto pt-8">
          <p className="text-zinc-500 text-xs uppercase tracking-wider mb-2">players</p>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => (
              <div key={m.user_id} className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm bg-zinc-800 text-zinc-400">
                {m.users.nickname}
              </div>
            ))}
          </div>
        </div>
      </main>
    )
  }

  // REVEALED — group by round, show totals
  const rounds = Array.from({ length: totalRounds }, (_, i) => i + 1)
  const userTotals: Record<string, { nickname: string; total: number }> = {}
  submissions.forEach((s) => {
    if (!userTotals[s.user_id]) userTotals[s.user_id] = { nickname: s.nickname, total: 0 }
    userTotals[s.user_id].total += s.score ?? 0
  })
  const leaderboard = Object.entries(userTotals)
    .sort(([, a], [, b]) => b.total - a.total)

  return (
    <main className="min-h-screen bg-zinc-950 text-white p-6 max-w-md mx-auto">
      <h1 className="text-2xl font-bold mb-6">results</h1>

      {/* Leaderboard */}
      <div className="space-y-2 mb-8">
        {leaderboard.map(([uid, { nickname, total }], i) => (
          <div
            key={uid}
            className={`bg-zinc-900 rounded-2xl px-4 py-3 flex items-center justify-between ${uid === user?.id ? 'ring-1 ring-indigo-500' : ''}`}
          >
            <div className="flex items-center gap-3">
              <span className="text-zinc-500 w-5 text-sm">{i + 1}</span>
              <span className="font-medium">{nickname}</span>
            </div>
            <span className="text-lg font-bold text-indigo-400">{total} pts</span>
          </div>
        ))}
      </div>

      {/* Per-round breakdown */}
      {rounds.map((r) => {
        const promptId = room.prompt_ids?.[r - 1]
        const promptText = promptId ? promptTexts[promptId] : ''
        const roundSubs = submissions.filter((s) => (s as any).round === r)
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
                    <span className="text-zinc-500">{s.matched_answer ?? <span className="text-red-400">— ({s.raw_answer})</span>}</span>
                  </div>
                  <span className="text-indigo-400 font-semibold text-xs">
                    {s.score ? `${TIER_LABELS[s.score] ?? ''} +${s.score}` : '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )
      })}

      <button onClick={() => router.back()} className="w-full mt-4 bg-zinc-800 hover:bg-zinc-700 rounded-xl py-3 font-semibold transition-colors">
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
