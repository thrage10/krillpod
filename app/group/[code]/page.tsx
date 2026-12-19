'use client'

import { Suspense } from 'react'
import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getLocalUser } from '@/lib/identity'
import { getGameDate } from '@/lib/game-date'
import { TIME_OPTIONS, nextDeadlineET, deadlineLabel } from '@/lib/deadline'
import type { Group, Room } from '@/lib/types'
import { TIER_POINTS } from '@/lib/types'

function GroupPageInner() {
  const { code } = useParams<{ code: string }>()
  const router = useRouter()
  const [group, setGroup] = useState<Group | null>(null)
  const [members, setMembers] = useState<{ nickname: string }[]>([])
  const [rooms, setRooms] = useState<Room[]>([])
  const [leaderboard, setLeaderboard] = useState<{ nickname: string; total: number; games: number }[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [mode, setMode] = useState<'async' | 'sync'>('async')
  const [deadlineHour, setDeadlineHour] = useState(18) // 6pm ET default
  const [todayPromptId, setTodayPromptId] = useState<string | null>(null)

  const user = getLocalUser()

  useEffect(() => {
    if (!user) { router.push('/'); return }
    loadGroup()
  }, [code])

  async function loadGroup() {
    const supabase = createClient()

    const { data: g } = await supabase
      .from('groups')
      .select()
      .eq('invite_code', code)
      .single()

    if (!g) { router.push('/'); return }
    setGroup(g)

    const { data: memberRows } = await supabase
      .from('group_members')
      .select('users(nickname)')
      .eq('group_id', g.id)

    setMembers((memberRows ?? []).map((r: any) => ({ nickname: r.users?.nickname ?? '?' })))

    const { data: roomRows } = await supabase
      .from('rooms')
      .select()
      .eq('group_id', g.id)
      .order('created_at', { ascending: false })
      .limit(10)

    setRooms(roomRows ?? [])

    // Build all-time leaderboard from revealed rooms
    const revealedIds = (roomRows ?? [])
      .filter((r: Room) => r.status === 'revealed')
      .map((r: Room) => r.id)

    if (revealedIds.length > 0) {
      const { data: subs } = await supabase
        .from('submissions')
        .select('user_id, score, room_id, users(nickname)')
        .in('room_id', revealedIds)

      const totals: Record<string, { nickname: string; total: number; games: Set<string> }> = {}
      ;(subs ?? []).forEach((s: any) => {
        const uid = s.user_id
        const pts = TIER_POINTS[s.score ?? 0] ?? (s.score ?? 0)
        if (!totals[uid]) totals[uid] = { nickname: s.users?.nickname ?? '?', total: 0, games: new Set() }
        totals[uid].total += pts
        totals[uid].games.add(s.room_id ?? '')
      })
      setLeaderboard(
        Object.values(totals)
          .map(({ nickname, total, games }) => ({ nickname, total, games: games.size }))
          .sort((a, b) => b.total - a.total)
      )
    }

    const gameDate = getGameDate()
    const { data: prompt } = await supabase
      .from('prompts')
      .select('id')
      .eq('prompt_date', gameDate)
      .eq('krillion_prompt_id', 'p1')
      .single()

    setTodayPromptId(prompt?.id ?? null)
    setLoading(false)
  }

  async function handleCreateRoom() {
    if (!group || !user || !todayPromptId) return
    setCreating(true)

    const deadline = mode === 'async'
      ? nextDeadlineET(deadlineHour).toISOString()
      : null

    const res = await fetch('/api/room', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ groupId: group.id, promptId: todayPromptId, mode, deadline, hostId: user.id }),
    })
    setCreating(false)

    if (res.ok) {
      const room = await res.json()
      router.push(`/room/${room.id}`)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
        <p className="text-zinc-500">loading...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-white p-6 max-w-md mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">{group?.name}</h1>
          <p className="text-zinc-500 text-sm tracking-widest">{code}</p>
        </div>
        <button
          onClick={() => navigator.clipboard.writeText(window.location.href)}
          className="text-xs bg-zinc-800 hover:bg-zinc-700 px-3 py-2 rounded-lg transition-colors"
        >
          copy invite
        </button>
      </div>

      <div className="mb-6">
        <p className="text-zinc-500 text-xs uppercase tracking-wider mb-2">members</p>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <span key={m.nickname} className="bg-zinc-800 px-3 py-1 rounded-full text-sm">{m.nickname}</span>
          ))}
        </div>
      </div>

      {todayPromptId ? (
        <div className="bg-zinc-900 rounded-2xl p-4 mb-6 space-y-4">
          <p className="font-semibold">start today's game</p>
          <div className="flex gap-2">
            {(['async', 'sync'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`flex-1 py-2 rounded-xl text-sm font-medium transition-colors ${mode === m ? 'bg-indigo-600' : 'bg-zinc-800 hover:bg-zinc-700'}`}
              >
                {m === 'async' ? 'async (play anytime)' : 'sync (play together)'}
              </button>
            ))}
          </div>
          {mode === 'async' && (
            <div>
              <p className="text-zinc-400 text-xs mb-1">reveal answers at</p>
              <p className="text-zinc-500 text-xs mb-2">
                {deadlineLabel(nextDeadlineET(deadlineHour))}
              </p>
              <div className="flex gap-2">
                {TIME_OPTIONS.map((opt) => (
                  <button
                    key={opt.hourET}
                    onClick={() => setDeadlineHour(opt.hourET)}
                    className={`flex-1 py-2 rounded-xl text-sm transition-colors ${deadlineHour === opt.hourET ? 'bg-indigo-600' : 'bg-zinc-800 hover:bg-zinc-700'}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button
            onClick={handleCreateRoom}
            disabled={creating}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 rounded-xl py-3 font-semibold transition-colors"
          >
            {creating ? 'creating...' : 'create room'}
          </button>
        </div>
      ) : (
        <div className="bg-zinc-900 rounded-2xl p-4 mb-6">
          <p className="text-zinc-500 text-sm">today's prompts haven't been fetched yet. check back after 5am UTC.</p>
        </div>
      )}

      {leaderboard.length > 0 && (
        <div className="mb-6">
          <p className="text-zinc-500 text-xs uppercase tracking-wider mb-2">leaderboard</p>
          <div className="space-y-2">
            {leaderboard.map(({ nickname, total, games }, i) => (
              <div key={nickname} className={`bg-zinc-900 rounded-2xl px-4 py-3 flex items-center justify-between ${nickname === user?.id ? 'ring-1 ring-indigo-500' : ''}`}>
                <div className="flex items-center gap-3">
                  <span className="text-zinc-500 w-5 text-sm">{i + 1}</span>
                  <div>
                    <p className="font-medium leading-tight">{nickname}</p>
                    <p className="text-zinc-500 text-xs">{games} game{games !== 1 ? 's' : ''}</p>
                  </div>
                </div>
                <span className="text-lg font-bold text-indigo-400">{total} pts</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {rooms.length > 0 && (
        <div>
          <p className="text-zinc-500 text-xs uppercase tracking-wider mb-2">past games</p>
          <div className="space-y-2">
            {rooms.map((r) => (
              <button
                key={r.id}
                onClick={() => router.push(`/room/${r.id}`)}
                className="w-full bg-zinc-900 hover:bg-zinc-800 rounded-xl px-4 py-3 text-left flex justify-between items-center transition-colors"
              >
                <span className="text-sm">{new Date(r.created_at).toLocaleDateString()}</span>
                <span className={`text-xs px-2 py-1 rounded-full ${
                  r.status === 'revealed' ? 'bg-green-900 text-green-300' :
                  r.status === 'active' ? 'bg-indigo-900 text-indigo-300' :
                  'bg-zinc-800 text-zinc-400'
                }`}>{r.status}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </main>
  )
}

export default function GroupPage() {
  return (
    <Suspense fallback={
      <main className="min-h-screen bg-zinc-950 text-white flex items-center justify-center">
        <p className="text-zinc-500">loading...</p>
      </main>
    }>
      <GroupPageInner />
    </Suspense>
  )
}
