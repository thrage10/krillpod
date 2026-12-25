import type { createClient } from '@/lib/supabase/client'

type Supabase = ReturnType<typeof createClient>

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
