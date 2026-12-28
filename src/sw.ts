/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute, createHandlerBoundToURL } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> }

cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

interface PushPayload {
  title: string
  body: string
  url: string
  tag: string
  /** Teslim kaydı ve "aldım" adresi; sunucu yanıt gelene kadar yeniden gönderir */
  id?: string
  ack?: string
}

/** Sunucuya "bildirim ulaştı" der. Telefon yeni açılmışken ağ gecikebilir; birkaç kez dener. */
async function acknowledge({ id, ack }: PushPayload) {
  if (!id || !ack) return
  for (const wait of [0, 2000, 6000]) {
    if (wait) await new Promise((r) => setTimeout(r, wait))
    try {
      // text/plain: ön istek (CORS preflight) gerekmesin
      const res = await fetch(ack, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ ack: id }) })
      if (res.ok) return
    } catch {
      /* yeniden dene */
    }
  }
}

type BadgeNavigator = WorkerNavigator & {
  setAppBadge?: (n?: number) => Promise<void>
  clearAppBadge?: () => Promise<void>
}

/** Ana ekran simgesindeki rozet = bildirim merkezinde duran Günce bildirimi sayısı */
async function syncBadge() {
  const nav = self.navigator as BadgeNavigator
  try {
    const n = (await self.registration.getNotifications()).length
    if (n) await nav.setAppBadge?.(n)
    else await nav.clearAppBadge?.()
  } catch {
    /* rozet desteklenmiyor */
  }
}

self.addEventListener('push', (event) => {
  let data: PushPayload
  try {
    data = event.data!.json()
  } catch {
    data = { title: 'Günce', body: event.data?.text() ?? '', url: '#/', tag: 'gunce' }
  }
  const shown = self.registration.showNotification(data.title, {
    body: data.body,
    tag: data.tag,
    icon: 'pwa-192x192.png',
    badge: 'pwa-64x64.png',
    data: { url: data.url },
  })
  event.waitUntil(Promise.all([shown.then(syncBadge), shown.then(() => acknowledge(data))]))
})

// Bildirim kaydırılıp kapatılınca (tarayıcı bu olayı gönderiyorsa) rozeti güncelle
self.addEventListener('notificationclose', (event) => {
  event.waitUntil(syncBadge())
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const hash: string = event.notification.data?.url ?? '#/'
  const target = new URL(self.registration.scope)
  target.hash = hash.replace(/^#/, '')
  event.waitUntil(
    (async () => {
      await syncBadge()
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const client = all.find((c) => c.url.startsWith(self.registration.scope))
      if (client) {
        await client.focus()
        client.postMessage({ type: 'navigate', hash })
        return
      }
      await self.clients.openWindow(target.href)
    })(),
  )
})
