// Browser side of push notifications: turning them on and off for this device.
export type PushState = 'on' | 'off' | 'blocked' | 'needs-install' | 'unsupported'

function applicationServerKey() {
  const base64 = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0))
}

async function save(userId: string, subscription: PushSubscription) {
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userId, subscription }),
  })
  if (!res.ok) throw new Error(`subscribe ${res.status}`)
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
  await save(userId, subscription)
  return 'on'
}

// Call straight from a tap, or iPhones won't show the permission prompt.
export async function turnOnPush(userId: string): Promise<PushState> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  const registration = await navigator.serviceWorker.ready
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: applicationServerKey(),
  })
  try {
    await save(userId, subscription)
  } catch (e) {
    await subscription.unsubscribe()
    throw e
  }
  return 'on'
}

export async function turnOffPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration('/')
  const subscription = await registration?.pushManager?.getSubscription()
  if (!subscription) return
  const { endpoint } = subscription
  // Unsubscribing alone stops delivery; the row is cleaned up on the next send if this fails.
  await subscription.unsubscribe()
  await fetch('/api/push/subscribe', {
    method: 'DELETE',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ endpoint }),
    keepalive: true,
  })
}
