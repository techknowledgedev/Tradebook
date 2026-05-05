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

/**
 * Middleware factory that guards a procedure behind a license feature.
 * Throws FORBIDDEN if the current license does not include the feature.
 *
 * Usage: protectedProcedure.use(requireFeature('barcode')).query(...)
 */
export function requireFeature(featureId: string) {
  return t.middleware(({ ctx, next }) => {
    if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED' })
    const features = ctx.licenseFeatures ?? []
    if (!features.includes('all') && !features.includes(featureId)) {
      throw new TRPCError({
        code:    'FORBIDDEN',
        message: `Feature '${featureId}' requires a premium license.`,
      })
    }
    return next({ ctx: { ...ctx, user: ctx.user } })
  })
}
