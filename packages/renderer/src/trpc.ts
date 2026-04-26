import { createTRPCReact }     from '@trpc/react-query'
import { createTRPCClient }    from '@trpc/client'
import type { AppRouter }      from '@tradebook/shared'
import { createPlatformLink }  from './platform'
import { useAuthStore }        from './stores/auth.store'

export const trpc = createTRPCReact<AppRouter>()

/** Singleton tRPC client — reads auth token from the Zustand store */
export function buildTrpcClient() {
  return trpc.createClient({
    links: [
      createPlatformLink(() => useAuthStore.getState().token),
    ],
  })
}
