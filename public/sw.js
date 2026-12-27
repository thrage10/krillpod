// Service worker: shows push notifications and opens the app when one is tapped.
// It caches nothing, so it can never serve a stale page.
self.addEventListener('push', (event) => {
  const { title = 'KRILLPOD', body = '', url = '/', tag, renotify = false } = event.data?.json() ?? {}
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, renotify: renotify && !!tag, icon: '/icon-192.png', data: { url } })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow(event.notification.data?.url ?? '/'))
})
