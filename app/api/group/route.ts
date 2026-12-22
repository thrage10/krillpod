import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getPostHogServer } from '@/lib/posthog-server'
import { logToPostHog } from '@/lib/posthog-logger'

// POST /api/group — create a group
export async function POST(req: Request) {
  const { name, userId } = await req.json()
  if (!name || !userId) return NextResponse.json({ error: 'missing fields' }, { status: 400 })

  const supabase = await createClient()

  // Check for existing group with same name (case-insensitive)
  const { data: existing } = await supabase
    .from('groups')
    .select('id')
    .ilike('name', name.trim())
    .limit(1)

  if (existing && existing.length > 0) {
    return NextResponse.json({ error: 'a group with that name already exists — try a different name' }, { status: 409 })
  }

  const { data: group, error } = await supabase
    .from('groups')
    .insert({ name: name.trim(), owner_id: userId })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Add creator as a member
  await supabase.from('group_members').insert({ group_id: group.id, user_id: userId })

  const posthog = getPostHogServer()
  if (posthog) {
    posthog.capture({
      distinctId: userId,
      event: 'group_created',
      properties: { group_id: group.id },
    })
    await posthog.flush().catch(() => {})
  }

  logToPostHog('info', 'group created', { group_id: group.id, posthogDistinctId: userId })

  return NextResponse.json(group)
}
