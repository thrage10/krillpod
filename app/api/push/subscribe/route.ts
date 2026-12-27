// /api/push/subscribe — POST saves this device's push subscription for a player and
// which dives it wants to hear about, DELETE removes it.
import { NextResponse } from 'next/server'
import { isPushEndpoint, pushDb } from '@/lib/push'

export async function POST(req: Request) {
  const { userId, subscription, choice } = await req.json()
  const { p256dh, auth } = subscription?.keys ?? {}
  if (!userId || !isPushEndpoint(subscription?.endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string') {
    return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  }
  if (choice !== undefined && choice !== 'all' && choice !== 'higher_scores') {
    return NextResponse.json({ error: 'bad choice' }, { status: 400 })
  }
  // Keyed by device, so a new player on the same device takes the row over.
  // Leaving notify_when out keeps what's saved, or the default for a new device.
  const { data, error } = await pushDb()
    .from('push_subscriptions')
    .upsert(
      { endpoint: subscription.endpoint, user_id: userId, p256dh, auth, ...(choice && { notify_when: choice }) },
      { onConflict: 'endpoint' },
    )
    .select('notify_when')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ choice: data.notify_when })
}

export async function DELETE(req: Request) {
  const { endpoint } = await req.json()
  if (!isPushEndpoint(endpoint)) return NextResponse.json({ error: 'missing fields' }, { status: 400 })
  const { error } = await pushDb().from('push_subscriptions').delete().eq('endpoint', endpoint)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
