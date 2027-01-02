'use client'

/**
 * Global leaderboard — every Krillpod player by lifetime average, best first.
 * Route: /group/leaderboard
 * You need a few finished dives to be ranked, so one lucky day can't top the list.
 */

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import AverageTable, { type Member } from '@/components/AverageTable'
import BackChevron from '@/components/BackChevron'
import { LoadingKrill } from '@/components/Loading'
import { getLocalUser } from '@/lib/identity'
import { createClient } from '@/lib/supabase/client'

const MIN_DIVES = 5
const TOP = 100

type Row = { user_id: string; nickname: string; average: number; dives: number; has_krillion: boolean }
type Board = { members: Member[]; krillionUserIds: Set<string>; myDives: number }

async function loadBoard(myUserId: string): Promise<Board> {
  const supabase = createClient()
  const columns = 'user_id, nickname, average, dives, has_krillion'
  const [top, mine] = await Promise.all([
    supabase
      .from('player_averages')
      .select(columns)
      .gte('dives', MIN_DIVES)
      .order('average', { ascending: false })
      .order('dives', { ascending: false })
      .order('user_id')
      .limit(TOP),
    supabase.from('player_averages').select(columns).eq('user_id', myUserId).maybeSingle(),
  ])
  if (top.error) throw top.error
  if (mine.error) throw mine.error

  const rows: Row[] = top.data
  // Equal averages share a rank.
  const ranks = rows.map(r => rows.findIndex(other => other.average === r.average) + 1)
  const me: Row | null = mine.data
  // Ranked, but below the top of the list: your row goes at the end with your real rank.
  if (me && me.dives >= MIN_DIVES && !rows.some(r => r.user_id === me.user_id)) {
    const { count, error } = await supabase
      .from('player_averages')
      .select('user_id', { count: 'exact', head: true })
      .gte('dives', MIN_DIVES)
      .gt('average', me.average)
    if (error) throw error
    rows.push(me)
    ranks.push((count ?? 0) + 1)
  }

  return {
    members: rows.map((r, i) => ({ userId: r.user_id, nickname: r.nickname, average: r.average, dives: r.dives, rank: ranks[i] })),
    krillionUserIds: new Set(rows.filter(r => r.has_krillion).map(r => r.user_id)),
    myDives: me?.dives ?? 0,
  }
}

export default function LeaderboardPage() {
  const router = useRouter()
  const [board, setBoard] = useState<Board | null>(null)
  const [failed, setFailed] = useState(false)
  const user = getLocalUser()

  const load = useCallback(() => {
    const me = getLocalUser()
    if (!me) { router.push('/'); return }
    loadBoard(me.id).then(
      next => { setBoard(next); setFailed(false) },
      () => setFailed(true),
    )
  }, [router])

  useEffect(load, [load])

  const divesToGo = board ? MIN_DIVES - board.myDives : 0

  return (
    <main className="min-h-screen p-6">
      <div className="kp-column"><BackChevron label="Home" onClick={() => router.push('/group')} /></div>
      {board ? (
        <div className="kp-column kp-appear">
          <h1 className="kp-cyan text-[44px] leading-tight tracking-wider uppercase mt-4 mb-6" style={{ textShadow: '0 0 20px #4de3ff4d' }}>GLOBAL LEADERBOARD</h1>
          {divesToGo > 0 && (
            <div className="p-4 mb-6 uppercase tracking-wider" style={{ background: '#0d2234', boxShadow: '0 0 0 1px #4de3ff, 0 0 20px #4de3ff20' }}>
              <p className="kp-cyan text-xl">{divesToGo} MORE {divesToGo === 1 ? 'DIVE' : 'DIVES'} TO GET RANKED</p>
              <p className="kp-drift text-lg">YOU NEED {MIN_DIVES} FINISHED DIVES TO JOIN THE LEADERBOARD.</p>
            </div>
          )}
          {board.members.length > 0
            ? <AverageTable title="AVERAGE SCORE" members={board.members} myUserId={user?.id} krillionUserIds={board.krillionUserIds} pinMe />
            : <p className="kp-drift uppercase tracking-wider text-lg">NOBODY IS RANKED YET.</p>}
        </div>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
          {failed
            ? <button className="kp-btn-cyan pointer-events-auto" style={{ width: 'auto' }} onClick={load}>COULDN&apos;T LOAD THE LEADERBOARD — RETRY</button>
            : <LoadingKrill />}
        </div>
      )}
    </main>
  )
}
