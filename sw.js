// Only cache this project. Never cache a live estimate or another Pages site.
const prefix = 'northbound-131-board-'
const version = prefix + 'v4'
const base = self.registration.scope
const assets = [
  './',
  './index.html',
  './site.css',
  './board.js',
  './arrivals.js',
  './reminders.js',
  './times.json',
  './seattle.svg',
  './manifest.webmanifest',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
].map((x) => new URL(x, base).href)
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version)
      await cache.addAll(assets)
      await self.skipWaiting()
    })()
  )
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== version) await caches.delete(key)
      await self.clients.claim()
    })()
  )
)
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !assets.includes(e.request.url)) return
  e.respondWith(
    (async () => {
      const cache = await caches.open(version)
      try {
        const res = await fetch(e.request, { signal: AbortSignal.timeout(4500) })
        if (res.ok) await cache.put(e.request, res.clone())
        if (res.ok) return res
        return (await cache.match(e.request)) || res
      } catch {
        return (await cache.match(e.request)) || Response.error()
      }
    })()
  )
})
