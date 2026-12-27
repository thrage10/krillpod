'use client'

/**
 * Group screen — one group's day.
 * Route: /group/[inviteCode]   (this URL is the shareable invite link)
 *        ?date=<YYYY-MM-DD>    a past day instead of today
 *        ?player=<userId>      show this player's dive in full instead of yours
 * Until you finish today's dive it shows the button to play. After that it's the
 * recap of your dive next to the group's.
 */

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import BackChevron from '@/components/BackChevron'
import DayRecap from '@/components/DayRecap'
import GroupMembers, { type Member } from '@/components/GroupMembers'
import KrillLogo from '@/components/KrillLogo'
import PushToggle from '@/components/PushToggle'
import ScoreTable from '@/components/ScoreTable'
import TodaysDive from '@/components/TodaysDive'
import { answeredCount, fetchDay, type Day } from '@/lib/day'
import { getGameDate } from '@/lib/game-date'
import { getLocalUser } from '@/lib/identity'
import { createClient } from '@/lib/supabase/client'

const MAX_PAST_GAMES = 10

type GroupView = { name: string; members: Member[]; pastDates: string[]; day: Day; isToday: boolean }

async function loadGroup(inviteCode: string, date: string | null): Promise<GroupView | null> {
  const supabase = createClient()
  const { data: group, error } = await supabase
    .from('groups')
    .select('name, group_members(user_id, users(nickname))')
    .eq('invite_code', inviteCode)
    .maybeSingle()
  if (error) throw error
  if (!group) return null
  // Typed as an array, but a to-one join returns a single row.
  const people = group.group_members.map(m => ({
    userId: m.user_id as string,
    nickname: (m.users as unknown as { nickname: string } | null)?.nickname ?? '?',
  }))
  const ids = people.map(p => p.userId)

  const today = getGameDate()
  const [day, { data: dives }] = await Promise.all([
    fetchDay(supabase, date ?? today, ids),
    supabase
      .from('dives')
      .select('user_id, prompt_date, total, rounds')
      .in('user_id', ids)
      .order('prompt_date', { ascending: false }),
  ])

  // A dive still in progress would drag its player's average down.
  const finished = (dives ?? []).filter(d => d.prompt_date < today || d.rounds >= day.prompts.length)
  const members = people
    .map(p => {
      const totals = finished.filter(d => d.user_id === p.userId).map(d => d.total as number)
      return { ...p, dives: totals.length, average: totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null }
    })
    .sort((a, b) => (b.average ?? -1) - (a.average ?? -1))

  const pastDates = [...new Set((dives ?? []).map(d => d.prompt_date as string))].filter(d => d < today).slice(0, MAX_PAST_GAMES)
  return { name: group.name, members, pastDates, day, isToday: day.date === today }
}

const formatDate = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase()

function GroupScreen() {
  const { inviteCode } = useParams<{ inviteCode: string }>()
  const router = useRouter()
  const params = useSearchParams()
  const date = params.get('date')
  const playerId = params.get('player')
  const [view, setView] = useState<GroupView | null>(null)
  const [failed, setFailed] = useState(false)
  const user = getLocalUser()

  const load = useCallback(async () => {
    try {
      const next = await loadGroup(inviteCode, date)
      if (!next) { router.push('/group'); return }
      setView(next)
      setFailed(false)
    } catch { setFailed(true) }
  }, [inviteCode, date, router])

  useEffect(() => {
    if (!getLocalUser()) { router.push('/'); return }
    load()
    if (date) return
    // Scores appear as the group dives.
    const today = getGameDate()
    const channel = createClient()
      .channel(`group:${inviteCode}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'submissions', filter: `prompt_date=eq.${today}` }, load)
      .subscribe()
    return () => { channel.unsubscribe() }
  }, [inviteCode, date, load, router])

  // Picking someone in the table brings their dive into view.
  const loaded = !!view
  useEffect(() => {
    if (playerId && loaded) document.getElementById('dive')?.scrollIntoView({ behavior: 'smooth' })
  }, [playerId, loaded])

  if (!view) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        {failed
          ? <button className="kp-btn-cyan" style={{ width: 'auto' }} onClick={load}>COULDN&apos;T LOAD THIS GROUP — RETRY</button>
          : <p className="kp-drift tracking-widest uppercase">LOADING...</p>}
      </main>
    )
  }

  const { name, members, pastDates, day, isToday } = view
  const me = day.players.find(p => p.userId === user?.id)
  const answered = answeredCount(me)
  // The recap gives away today's answers, so it waits until your own dive is finished.
  const showRecap = !isToday || (day.prompts.length > 0 && answered >= day.prompts.length)
  const selectedId = playerId ?? me?.userId
  const memberTable = <GroupMembers members={members} myUserId={user?.id} />

  const pushToggle = user && <PushToggle userId={user.id} />

  const select = (userId: string) => {
    const next = new URLSearchParams(params)
    if (userId === user?.id) next.delete('player')
    else next.set('player', userId)
    router.push(`/group/${inviteCode}?${next}`, { scroll: false })
    // Covers going back to your own dive, which has no ?player to react to.
    if (userId === user?.id) document.getElementById('dive')?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <main className="min-h-screen p-6">
      <div className="max-w-md mx-auto">
        <BackChevron
          label={isToday ? 'My groups' : 'Back to today'}
          onClick={() => router.push(isToday ? '/group' : `/group/${inviteCode}`)}
        />
        {showRecap ? (
          <div className={isToday ? 'mb-2' : 'mb-6'}>
            <h1 className="kp-pink text-4xl tracking-widest uppercase" style={{ textShadow: '0 0 20px #ff5d8f4d', overflowWrap: 'anywhere' }}>{name}</h1>
            {!isToday && <p className="kp-cyan tracking-wider uppercase text-xl">{formatDate(day.date)}</p>}
          </div>
        ) : (
          <div className="text-center mb-8">
            <div className="flex justify-center mb-3"><KrillLogo size={1} /></div>
            <h1 className="kp-title text-5xl sm:text-7xl mb-2">KRILLPOD</h1>
            <h2 className="kp-cyan text-3xl tracking-wider uppercase" style={{ textShadow: '0 0 20px #4de3ff4d' }}>{name}</h2>
          </div>
        )}
      </div>

      {showRecap ? (
        <DayRecap
          day={day}
          isToday={isToday}
          myUserId={user?.id}
          selectedId={selectedId}
          table={
            <ScoreTable
              title={isToday ? "TODAY'S GAME" : 'GROUP DIVES'}
              day={day}
              members={members}
              myUserId={user?.id}
              selectedId={selectedId}
              onSelect={select}
            />
          }
          members={memberTable}
        />
      ) : (
        <div className="max-w-md mx-auto">
          <TodaysDive
            prompts={day.prompts.length}
            answered={answered}
            total={me?.total ?? 0}
            onOpen={() => router.push(`/dive/${day.date}`)}
          />
          {pushToggle}
          {memberTable}
        </div>
      )}

      {showRecap && isToday && pushToggle && <div className="max-w-md mx-auto">{pushToggle}</div>}

      {isToday && pastDates.length > 0 && (
        <div className="max-w-md mx-auto">
          <p className="kp-drift uppercase tracking-widest text-base mb-3">PAST GAMES</p>
          <div className="flex flex-col gap-2">
            {pastDates.map(d => (
              <button
                key={d}
                onClick={() => router.push(`/group/${inviteCode}?date=${d}`)}
                className="flex justify-between items-center px-4 py-3 text-left tracking-wider text-lg uppercase"
                style={{ background: '#101d33', boxShadow: '0 0 0 1px #1b3050', fontFamily: 'var(--font-vt323), monospace', cursor: 'pointer' }}
              >
                <span className="kp-foam">{formatDate(d)}</span>
                <span
                  className="text-base tracking-wider uppercase px-2 py-1"
                  style={{ background: '#0d2a1a', color: '#4de3ff', boxShadow: '0 0 0 1px #4de3ff40' }}
                >
                  FLASHBACK
                </span>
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
      <main className="min-h-screen flex items-center justify-center">
        <p className="kp-drift tracking-widest uppercase">LOADING...</p>
      </main>
    }>
      <GroupScreen />
    </Suspense>
  )
}
