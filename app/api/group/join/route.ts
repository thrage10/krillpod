import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// POST /api/group/join — join via invite code
export async function POST(req: Request) {
  const { inviteCode, userId } = await req.json()
  if (!inviteCode || !userId) return NextResponse.json({ error: 'missing fields' }, { status: 400 })

  const supabase = await createClient()

  const { data: group, error } = await supabase
    .from('groups')
    .select()
    .eq('invite_code', inviteCode.toUpperCase())
    .single()

  if (error || !group) return NextResponse.json({ error: 'group not found' }, { status: 404 })

  await supabase
    .from('group_members')
    .upsert({ group_id: group.id, user_id: userId }, { onConflict: 'group_id,user_id', ignoreDuplicates: true })

  return NextResponse.json(group)
}
