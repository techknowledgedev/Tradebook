/**
 * PWA service-worker registration — web builds only.
 * Skipped in Electron (file:// / IPC transport) and in dev (Vite serves
 * source modules the SW must not cache).
 */
export function registerServiceWorker(): void {
  if (window.__ELECTRON__) return
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator)) return

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((registration) => {
        // When a new version is waiting, activate it; the page picks it up
        // on the next navigation (no forced reload mid-session).
        const promote = (worker: ServiceWorker | null) => {
          if (worker && navigator.serviceWorker.controller) worker.postMessage('SKIP_WAITING')
        }
        promote(registration.waiting)
        registration.addEventListener('updatefound', () => {
          const installing = registration.installing
          installing?.addEventListener('statechange', () => {
            if (installing.state === 'installed') promote(installing)
          })
        })
      })
      .catch((err) => console.warn('[pwa] service worker registration failed:', err))
  })
}
