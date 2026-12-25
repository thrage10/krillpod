import { getGameDate } from '@/lib/game-date'
import type { createClient } from '@/lib/supabase/client'

type Supabase = ReturnType<typeof createClient>
type MyGroup = { name: string; invite_code: string; group_members: { user_id: string }[] }

// Your pod: everyone in any group you're in, including you.
export async function fetchPodIds(supabase: Supabase, userId: string): Promise<string[]> {
  const { data: mine, error } = await supabase.from('group_members').select('group_id').eq('user_id', userId)
  if (error) throw error
  const { data: members, error: membersError } = await supabase
    .from('group_members')
    .select('user_id')
    .in('group_id', (mine ?? []).map(m => m.group_id))
  if (membersError) throw membersError
  return [...new Set([userId, ...(members ?? []).map(m => m.user_id as string)])]
}

// Which group to show someone: the one where the most people have dived today, then
// the biggest, then by name. Null if they aren't in any.
export async function bestGroupCode(supabase: Supabase, userId: string): Promise<string | null> {
  const { data: mine, error } = await supabase
    .from('group_members')
    .select('groups(name, invite_code, group_members(user_id))')
    .eq('user_id', userId)
  if (error) throw error
  // Typed as an array, but a to-one join returns a single row.
  const groups = mine.flatMap(m => (m.groups as unknown as MyGroup | null) ?? [])
  if (groups.length < 2) return groups[0]?.invite_code ?? null

  const { data: dives } = await supabase
    .from('dives')
    .select('user_id')
    .eq('prompt_date', getGameDate())
    .in('user_id', [...new Set(groups.flatMap(g => g.group_members.map(m => m.user_id)))])
  const dived = new Set((dives ?? []).map(d => d.user_id))
  const played = (g: MyGroup) => g.group_members.filter(m => dived.has(m.user_id)).length

  return groups.sort((a, b) =>
    played(b) - played(a) || b.group_members.length - a.group_members.length || a.name.localeCompare(b.name)
  )[0].invite_code
}

// Where to land someone: their best group, or home if they aren't in one.
export async function landingPath(supabase: Supabase, userId: string): Promise<string> {
  const code = await bestGroupCode(supabase, userId).catch(() => null)
  return code ? `/group/${code}` : '/group'
}
