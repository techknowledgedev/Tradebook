/*
 * TradeBook service worker — app-shell caching for the web/PWA build.
 *
 * Strategy:
 *   - navigations        → network-first, fall back to cached index.html (offline shell)
 *   - /assets/* (hashed) → cache-first (immutable filenames from Vite)
 *   - other same-origin GET (icons, manifest) → stale-while-revalidate
 *   - /trpc/* and /auth/* are NEVER cached — live data and credentials only
 *
 * Bump CACHE_VERSION when the caching logic changes; hashed assets rotate
 * automatically because their URLs change on every build.
 */
const CACHE_VERSION = 'v1'
const SHELL_CACHE   = `tradebook-shell-${CACHE_VERSION}`
const ASSET_CACHE   = `tradebook-assets-${CACHE_VERSION}`
const SHELL_URLS    = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/favicon.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS)),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter((k) => k.startsWith('tradebook-') && k !== SHELL_CACHE && k !== ASSET_CACHE)
          .map((k) => caches.delete(k)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // Live data + auth endpoints must always hit the network
  if (url.pathname.startsWith('/trpc') || url.pathname.startsWith('/auth') || url.pathname === '/health') return

  // SPA navigations: network-first with offline fallback to the cached shell
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request)
          const cache = await caches.open(SHELL_CACHE)
          if (fresh.ok) cache.put('/', fresh.clone())
          return fresh
        } catch {
          const cached = await caches.match('/')
          return cached ?? Response.error()
        }
      })(),
    )
    return
  }

  // Hashed build assets: immutable, cache-first
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request)
        if (cached) return cached
        const fresh = await fetch(request)
        if (fresh.ok) {
          const cache = await caches.open(ASSET_CACHE)
          cache.put(request, fresh.clone())
        }
        return fresh
      })(),
    )
    return
  }

  // Everything else (icons, manifest, favicon): stale-while-revalidate
  event.respondWith(
    (async () => {
      const cached = await caches.match(request)
      const refresh = fetch(request)
        .then(async (fresh) => {
          if (fresh.ok) {
            const cache = await caches.open(SHELL_CACHE)
            cache.put(request, fresh.clone())
          }
          return fresh
        })
        .catch(() => undefined)
      return cached ?? (await refresh) ?? Response.error()
    })(),
  )
})
