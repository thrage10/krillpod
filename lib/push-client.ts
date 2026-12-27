// Browser side of push notifications: turning them on and off for this device.
// 'all' is every finished dive; 'higher_scores' is only when someone tops your score.
export type PushChoice = 'all' | 'higher_scores' | 'off'
export type PushState = PushChoice | 'blocked' | 'needs-install' | 'unsupported'

// The player's last pick on this device. Browsers can give a device a new push address,
// which the server would otherwise save with the default choice.
const CHOICE_KEY = 'krillpod_push_choice'

export function rememberChoice(userId: string, choice: PushChoice) {
  localStorage.setItem(CHOICE_KEY, JSON.stringify({ userId, choice }))
}

export function rememberedChoice(userId: string): PushChoice | undefined {
  const saved = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? 'null')
  return saved?.userId === userId ? saved.choice : undefined
}

function applicationServerKey() {
  const base64 = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0))
}

// Without a choice, keeps the one already saved. Returns the choice now in force.
async function save(userId: string, subscription: PushSubscription, choice?: PushChoice): Promise<PushChoice> {
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId, subscription, choice }),
  })
  if (!res.ok) throw new Error(`subscribe ${res.status}`)
  return (await res.json()).choice
}

// Where this device stands. If it's already on, saves it again so the server's copy
// can't go missing or stay with a previous player.
export async function getPushState(userId: string): Promise<PushState> {
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) return 'unsupported'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    // iPhones and iPads only allow push once the app is on the Home Screen. iPads
    // call themselves Macs, but Macs have no touchscreen.
    const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
    return iOS ? 'needs-install' : 'unsupported'
  }
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
  if (Notification.permission === 'denied') return 'blocked'
  const subscription = await registration.pushManager.getSubscription()
  if (!subscription) return 'off'
  const remembered = rememberedChoice(userId)
  return save(userId, subscription, remembered === 'off' ? undefined : remembered)
}

// Turns notifications on, or changes which ones an already subscribed device gets. Call
// straight from a tap, or iPhones won't show the permission prompt.
export async function turnOnPush(userId: string, choice: PushChoice): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  const registration = await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  const subscription = existing ?? await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey(),
  })
  try {
    return await save(userId, subscription, choice)
  } catch (e) {
    if (!existing) await subscription.unsubscribe()
    throw e
  }
}

export async function turnOffPush(): Promise<'off'> {
  if (!('serviceWorker' in navigator)) return 'off'
  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager?.getSubscription()
  if (!subscription) return 'off'
  const { endpoint } = subscription
  // Unsubscribing alone stops delivery; the row is cleaned up on the next send if this fails.
  await subscription.unsubscribe()
  await fetch('/api/push/subscribe', {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint }),
    keepalive: true,
  })
  return 'off'
}
