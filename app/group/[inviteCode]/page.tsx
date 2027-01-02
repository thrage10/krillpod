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
import AverageTable, { type Member } from '@/components/AverageTable'
import BackChevron from '@/components/BackChevron'
import DayRecap from '@/components/DayRecap'
import GroupSwitcher, { type MyGroup } from '@/components/GroupSwitcher'
import KrillionMark from '@/components/KrillionMark'
import KrillLogo from '@/components/KrillLogo'
import Loading, { LoadingKrill } from '@/components/Loading'
import { usePush } from '@/components/PushProvider'
import ScoreTable from '@/components/ScoreTable'
import TodaysDive from '@/components/TodaysDive'
import { answeredCount, fetchDay, type Day } from '@/lib/day'
import { getGameDate } from '@/lib/game-date'
import { getLocalUser } from '@/lib/identity'
import { createClient } from '@/lib/supabase/client'

const MAX_PAST_GAMES = 10
const POD_NAME = { color: '#ff5d8f', textShadow: '0 0 20px #ff5d8f4d', overflowWrap: 'anywhere' } as const

type GroupView = {
  name: string; members: Member[]; pastDates: string[]; day: Day; isToday: boolean
  krillionUserIds: Set<string> // members who have ever scored a Krillion (+100)
  krillionDates: Set<string>   // days a member scored a Krillion (for the flashback list)
}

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
  const [day, { data: dives }, { data: krills }] = await Promise.all([
    fetchDay(supabase, date ?? today, ids),
    supabase
      .from('dives')
      .select('user_id, prompt_date, total, rounds')
      .in('user_id', ids)
      .order('prompt_date', { ascending: false }),
    // Every Krillion (+100) anyone in the group has ever scored — powers the gold-krill badges.
    supabase
      .from('submissions')
      .select('user_id, prompt_date')
      .in('user_id', ids)
      .eq('score', 100),
  ])

  const krillionUserIds = new Set((krills ?? []).map(k => k.user_id as string))
  const krillionDates = new Set((krills ?? []).map(k => k.prompt_date as string))

  // A dive still in progress would drag its player's average down.
  const finished = (dives ?? []).filter(d => d.prompt_date < today || d.rounds >= day.prompts.length)
  const members = people
    .map(p => {
      const totals = finished.filter(d => d.user_id === p.userId).map(d => d.total as number)
      return { ...p, dives: totals.length, average: totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null }
    })
    .sort((a, b) => (b.average ?? -1) - (a.average ?? -1))

  const pastDates = [...new Set((dives ?? []).map(d => d.prompt_date as string))].filter(d => d < today).slice(0, MAX_PAST_GAMES)
  return { name: group.name, members, pastDates, day, isToday: day.date === today, krillionUserIds, krillionDates }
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
  const [myGroups, setMyGroups] = useState<MyGroup[]>([])
  const user = getLocalUser()
  const push = usePush()

  // Every pod you're in, for the switcher on the recap heading. Independent of
  // which pod is on screen, so it's fetched once.
  useEffect(() => {
    const u = getLocalUser()
    if (!u) return
    let cancelled = false
    ;(async () => {
      const { data } = await createClient()
        .from('group_members')
        .select('groups(name, invite_code)')
        .eq('user_id', u.id)
      if (cancelled || !data) return
      setMyGroups(data.flatMap((r) => {
        const g = r.groups as unknown as { name: string; invite_code: string } | null
        return g ? [{ name: g.name, inviteCode: g.invite_code }] : []
      }))
    })()
    return () => { cancelled = true }
  }, [])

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
    // Phones cut that connection while the app is in the background, so catch up on
    // return, e.g. from tapping a notification. Past days are over and never need it.
    const onVisibilityChange = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      channel.unsubscribe()
    }
  }, [inviteCode, date, load, router])

  // Picking someone in the table brings their dive into view.
  const loaded = !!view
  useEffect(() => {
    if (playerId && loaded) document.getElementById('dive')?.scrollIntoView({ behavior: 'smooth' })
  }, [playerId, loaded])

  const back = (
    <BackChevron
      label={date ? 'Back to today' : 'My groups'}
      onClick={() => router.push(date ? `/group/${inviteCode}` : '/group')}
    />
  )

  // Also while switching days: the day being left would otherwise sit there until the next one replaced it.
  if (!view || (date ? view.day.date !== date : !view.isToday)) {
    return (
      <main className="min-h-screen p-6">
        <div className="kp-column">{back}</div>
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
          {failed
            ? <button className="kp-btn-cyan pointer-events-auto" style={{ width: 'auto' }} onClick={load}>COULDN&apos;T LOAD THIS GROUP — RETRY</button>
            : <LoadingKrill />}
        </div>
      </main>
    )
  }

  const { name, members, pastDates, day, isToday, krillionUserIds, krillionDates } = view
  const me = day.players.find(p => p.userId === user?.id)
  const answered = answeredCount(me)
  // The recap gives away today's answers, so it waits until your own dive is finished.
  const showRecap = !isToday || (day.prompts.length > 0 && answered >= day.prompts.length)
  const selectedId = playerId ?? me?.userId
  // Your dive is in and someone else's isn't: the moment hearing about it is useful.
  const offerPush = isToday && push.undecided
    && members.some(m => answeredCount(day.players.find(p => p.userId === m.userId)) < day.prompts.length)
  const memberTable = <AverageTable title="GROUP MEMBERS" members={members} myUserId={user?.id} krillionUserIds={krillionUserIds} />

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
      <div className="kp-column">{back}</div>
      <div key={day.date} className="kp-appear">
        <div className="kp-column">
          {showRecap ? (
            <div className={`mt-4 ${isToday ? 'mb-2' : 'mb-6'}`}>
              <GroupSwitcher name={name} groups={myGroups} currentCode={inviteCode} />
              {!isToday && <p className="kp-cyan tracking-wider uppercase text-xl">{formatDate(day.date)}</p>}
            </div>
          ) : (
            <div className="text-center mt-6 mb-8">
              <div className="flex justify-center mb-3"><KrillLogo size={1} /></div>
              <h1 className="kp-title text-5xl sm:text-7xl mb-2">KRILLPOD</h1>
              <h2 className="text-[44px] leading-tight tracking-wider uppercase" style={POD_NAME}>{name}</h2>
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
                krillionUserIds={krillionUserIds}
                selectedId={selectedId}
                onSelect={select}
                action={offerPush && (
                  <button className="kp-cyan uppercase tracking-widest text-base cursor-pointer" style={{ padding: '12px 0', margin: '-12px -0.1em -12px 0' }} onClick={push.openSettings}>NOTIFY ME</button>
                )}
              />
            }
            members={memberTable}
          />
        ) : (
          <div className="kp-column">
            <TodaysDive
              prompts={day.prompts.length}
              answered={answered}
              total={me?.total ?? 0}
              onOpen={() => router.push(`/dive/${day.date}`)}
            />
            {memberTable}
          </div>
        )}

        {isToday && pastDates.length > 0 && (
          <div className="kp-column">
            <p className="kp-drift uppercase tracking-widest text-base mb-3">PAST GAMES</p>
            <div className="flex flex-col gap-2">
              {pastDates.map(d => (
                <button
                  key={d}
                  onClick={() => router.push(`/group/${inviteCode}?date=${d}`)}
                  className="flex justify-between items-center px-4 py-3 text-left tracking-wider text-lg uppercase"
                  style={{ background: '#101d33', boxShadow: '0 0 0 1px #1b3050', fontFamily: 'var(--font-vt323), monospace', cursor: 'pointer' }}
                >
                  <span className="flex items-center">
                    <span className="kp-foam">{formatDate(d)}</span>
                    {krillionDates.has(d) && <KrillionMark />}
                  </span>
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
      </div>
    </main>
  )
}

export default function GroupPage() {
  return (
    <Suspense fallback={<Loading />}>
      <GroupScreen />
    </Suspense>
  )
}
