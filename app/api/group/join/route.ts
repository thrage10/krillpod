import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getPostHogServer } from '@/lib/posthog-server'

// POST /api/group/join — join by group name (case-insensitive)
export async function POST(req: Request) {
  const { groupName, userId } = await req.json()
  if (!groupName || !userId) return NextResponse.json({ error: 'missing fields' }, { status: 400 })

  const supabase = await createClient()

  const { data: rows } = await supabase
    .from('groups')
    .select()
    .ilike('name', groupName.trim())
    .limit(1)

  const group = rows?.[0]
  if (!group) return NextResponse.json({ error: 'group not found — check the name and try again' }, { status: 404 })

  await supabase
    .from('group_members')
    .upsert({ group_id: group.id, user_id: userId }, { onConflict: 'group_id,user_id', ignoreDuplicates: true })

  const posthog = getPostHogServer()
  if (posthog) {
    posthog.capture({
      distinctId: userId,
      event: 'group_joined',
      properties: { group_id: group.id },
    })
    await posthog.flush().catch(() => {})
  }

  return NextResponse.json(group)
}
