/**
 * Platform adapter — provides a uniform tRPC link factory for both Electron and web.
 *
 * Usage:
 *   import { createPlatformLink } from '@/platform'
 *   const link = createPlatformLink(getToken)
 *
 * The concrete implementation is chosen at runtime once and cached.
 */
import type { TRPCLink }   from '@trpc/client'
import { httpBatchLink }   from '@trpc/client'
import type { AppRouter }  from '@tradebook/shared'
import { observable }      from '@trpc/server/observable'

type GetToken = () => string | null

/** Build the correct tRPC link based on the current runtime environment */
export function createPlatformLink(getToken: GetToken): TRPCLink<AppRouter> {
  if (window.__ELECTRON__) {
    return buildIpcLink(getToken)
  }
  return buildHttpLink(getToken)
}

// ── IPC link (Electron) ──────────────────────────────────────────────────────
function buildIpcLink(getToken: GetToken): TRPCLink<AppRouter> {
  return () => ({ op }) =>
    observable((observer) => {
      const api = window.api
      if (!api) {
        observer.error(new Error('window.api not available') as Parameters<typeof observer.error>[0])
        return
      }
      api
        .trpc(op.path, op.type as 'query' | 'mutation', op.input, getToken() ?? undefined)
        .then((data) => {
          observer.next({ result: { type: 'data', data } })
          observer.complete()
        })
        .catch((err: unknown) => {
          observer.error(err as Parameters<typeof observer.error>[0])
        })
    })
}

// ── HTTP link (web) ──────────────────────────────────────────────────────────
// Uses tRPC's official httpBatchLink for correct request serialization.
// Mutations POST to /trpc/<path>?batch=1 with body {"0":{"json":{...}}}.
// The Vite dev proxy forwards /trpc/* → http://localhost:3000.
function buildHttpLink(getToken: GetToken): TRPCLink<AppRouter> {
  return httpBatchLink({
    url: '/trpc',
    fetch: (url, options) => fetch(url, { ...options, credentials: 'include' }),
    headers: () => {
      const token = getToken()
      return token ? { Authorization: `Bearer ${token}` } : {}
    },
  })
}
