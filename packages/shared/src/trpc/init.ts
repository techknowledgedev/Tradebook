import { TRPCError, initTRPC } from '@trpc/server'
import type { AppContext } from './context'

const t = initTRPC.context<AppContext>().create({
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        code: error.code,
      },
    }
  },
})

export const router             = t.router
export const publicProcedure    = t.procedure

const isAuthenticated = t.middleware(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED' })
  return next({ ctx: { ...ctx, user: ctx.user } })
})

const isAdminOrOwner = t.middleware(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED' })
  if (ctx.user.role !== 'admin' && ctx.user.role !== 'owner') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Requires admin or owner role' })
  }
  return next({ ctx: { ...ctx, user: ctx.user } })
})

export const protectedProcedure  = t.procedure.use(isAuthenticated)
export const adminProcedure      = t.procedure.use(isAdminOrOwner)
