// Server side of push notifications: who hears about a finished dive, and sending it.
import { createClient } from '@supabase/supabase-js'
import { sendNotification } from 'web-push'

type PodGroup = { name: string; invite_code: string; group_members: { user_id: string }[] }
type PushMessage = { title: string; body: string; url: string; tag: string; renotify: boolean }

export function pushDb() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
}

// The browsers' push services. Anything else isn't a real subscription, and we'd be
// sending requests to a URL of someone's choosing.
const PUSH_HOSTS = ['fcm.googleapis.com', '.push.apple.com', '.push.services.mozilla.com', '.notify.windows.com']

export function isPushEndpoint(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || !URL.canParse(endpoint)) return false
  const { protocol, hostname } = new URL(endpoint)
  return protocol === 'https:' && PUSH_HOSTS.some(h => (h.startsWith('.') ? hostname.endsWith(h) : hostname === h))
}

// One message per podmate. Someone who shares several groups with the finisher hears
// about one: a group that's now complete if there is one, otherwise the biggest.
// Gives the finisher's total but never their answers, since podmates may not have dived yet.
export function podMessages(
  groups: PodGroup[], finished: Set<string>, finisher: { id: string; nickname: string; total: number }, date: string,
): Map<string, PushMessage> {
  const ranked = groups
    .map(g => ({ ...g, size: g.group_members.length, done: g.group_members.filter(m => finished.has(m.user_id)).length }))
    .sort((a, b) => Number(b.done === b.size) - Number(a.done === a.size) || b.size - a.size)

  const messages = new Map<string, PushMessage>()
  for (const { name, invite_code, group_members, size, done } of ranked) {
    const everyone = done === size
    for (const { user_id } of group_members) {
      if (user_id === finisher.id || messages.has(user_id)) continue
      messages.set(user_id, {
        // iPhones add "from KRILLPOD" under the title, so the title stays short.
        title: `${finisher.nickname}: ${finisher.total}`,
        body: `${name}: ${done}/${size} done`,
        url: `/group/${invite_code}`,
        // Same tag all day, so each finish replaces the last notification. Only the
        // final one alerts again.
        tag: `${invite_code}:${date}`,
        renotify: everyone,
      })
    }
  }
  return messages
}

// What one device gets, or null if this dive isn't one it asked about. `theirTotal` is
// undefined until its player has finished their own dive.
export function messageFor(
  message: PushMessage, notifyWhen: string, theirTotal: number | undefined, finisher: { nickname: string; total: number },
): PushMessage | null {
  if (notifyWhen !== 'higher_scores') return message
  if (theirTotal === undefined || theirTotal >= finisher.total) return null
  return { ...message, title: `${finisher.nickname} beat you: ${finisher.total}`, renotify: true }
}

// Tell a player's podmates they've finished the day's dive. Never throws: a failed
// notification must not affect the dive.
export async function notifyPod(userId: string, date: string, rounds: number): Promise<void> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const privateKey = process.env.VAPID_PRIVATE_KEY
  if (!publicKey || !privateKey || !process.env.SUPABASE_SERVICE_ROLE_KEY) return

  try {
    const supabase = pushDb()
    const [user, memberships] = await Promise.all([
      supabase.from('users').select('nickname').eq('id', userId).single(),
      supabase.from('group_members').select('groups(name, invite_code, group_members(user_id))').eq('user_id', userId),
    ])
    if (user.error) throw user.error
    if (memberships.error) throw memberships.error
    // Typed as an array, but a to-one join returns a single row.
    const groups = memberships.data.flatMap(m => (m.groups as unknown as PodGroup | null) ?? [])
    const podIds = [...new Set(groups.flatMap(g => g.group_members.map(m => m.user_id)))]
    if (podIds.length < 2) return

    const [dives, subscriptions] = await Promise.all([
      supabase.from('dives').select('user_id, total').eq('prompt_date', date).gte('rounds', rounds).in('user_id', podIds),
      supabase.from('push_subscriptions').select('endpoint, user_id, p256dh, auth, notify_when').in('user_id', podIds).neq('user_id', userId),
    ])
    if (dives.error) throw dives.error
    if (subscriptions.error) throw subscriptions.error
    const totals = new Map(dives.data.map(d => [d.user_id as string, d.total as number]))
    const total = totals.get(userId)
    if (total === undefined) return
    const finisher = { id: userId, nickname: user.data.nickname as string, total }

    const messages = podMessages(groups, new Set(totals.keys()), finisher, date)
    // The subject tells Apple and Google whose notifications these are.
    const vapidDetails = { subject: 'https://krillpod.vercel.app', publicKey, privateKey }
    const gone: string[] = []
    await Promise.all(subscriptions.data.map(async ({ endpoint, user_id, p256dh, auth, notify_when }) => {
      const podMessage = messages.get(user_id)
      const message = podMessage && messageFor(podMessage, notify_when, totals.get(user_id), finisher)
      if (!message) return
      try {
        await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), { TTL: 6 * 3600, timeout: 10_000, vapidDetails })
      } catch (e) {
        const { statusCode } = e as { statusCode?: number }
        // The device unsubscribed or removed the app.
        if (statusCode === 404 || statusCode === 410) gone.push(endpoint)
        else console.error('push failed', statusCode ?? e)
      }
    }))
    if (gone.length > 0) await supabase.from('push_subscriptions').delete().in('endpoint', gone)
  } catch (e) {
    console.error('notifyPod failed', e)
  }
}
