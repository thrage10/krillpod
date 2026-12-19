import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// POST /api/group — create a group
export async function POST(req: Request) {
  const { name, userId } = await req.json()
  if (!name || !userId) return NextResponse.json({ error: 'missing fields' }, { status: 400 })

  const supabase = await createClient()

  const { data: group, error } = await supabase
    .from('groups')
    .insert({ name, owner_id: userId })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Add creator as a member
  await supabase.from('group_members').insert({ group_id: group.id, user_id: userId })

  return NextResponse.json(group)
}
