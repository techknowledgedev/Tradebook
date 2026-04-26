import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import bcrypt from 'bcryptjs'
const { compare, hash } = bcrypt
import { eq, sql } from 'drizzle-orm'
import { router, publicProcedure, protectedProcedure } from '../init'
import { users } from '../../schema/tables'
import { loginSchema, changePasswordSchema } from '../../schema/validators'

export const authRouter = router({
  /**
   * Login: verify credentials, create platform-specific session, return token.
   * Constant-time comparison prevents user enumeration via timing attacks.
   */
  login: publicProcedure
    .input(loginSchema)
    .mutation(async ({ ctx, input }) => {
      const [user] = await ctx.db
        .select({
          id:          users.id,
          username:    users.username,
          displayName: users.displayName,
          role:        users.role,
          branchId:    users.branchId,
          isActive:    users.isActive,
          passwordHash: users.passwordHash,
        })
        .from(users)
        .where(eq(users.username, input.username))
        .limit(1)

      // Always run bcrypt compare to prevent timing-based user enumeration
      const hashToCompare = user?.passwordHash ?? '$2b$12$invalidhashpadding000000000000000000000000000000000000'
      const isValid       = await compare(input.password, hashToCompare)

      if (!user || !user.isActive || !isValid) {
        throw new TRPCError({
          code:    'UNAUTHORIZED',
          message: 'Invalid username or password',
        })
      }

      const authUser = {
        id:          user.id,
        username:    user.username,
        displayName: user.displayName,
        role:        user.role as 'owner' | 'admin' | 'cashier' | 'viewer',
        branchId:    user.branchId,
      }

      // Update last login timestamp (fire-and-forget, non-blocking)
      ctx.db
        .update(users)
        .set({ lastLoginAt: new Date().toISOString() })
        .where(eq(users.id, user.id))
        .catch(() => void 0)

      const token = await ctx.createSession(authUser)
      return { user: authUser, token }
    }),

  /** Return current session user or null. */
  session: publicProcedure.query(({ ctx }) => ctx.user),

  /** Logout: destroy the current session. */
  logout: protectedProcedure.mutation(({ ctx }) => {
    ctx.destroySession()
    return { success: true }
  }),

  /** Change authenticated user's own password. */
  changePassword: protectedProcedure
    .input(changePasswordSchema)
    .mutation(async ({ ctx, input }) => {
      const [user] = await ctx.db
        .select({ id: users.id, passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, ctx.user.id))
        .limit(1)

      if (!user) throw new TRPCError({ code: 'NOT_FOUND' })

      const valid = await compare(input.currentPassword, user.passwordHash)
      if (!valid) {
        throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Current password is incorrect' })
      }

      const newHash = await hash(input.newPassword, 12)
      await ctx.db
        .update(users)
        .set({ passwordHash: newHash, version: sql`${users.version} + 1` })
        .where(eq(users.id, ctx.user.id))

      return { success: true }
    }),
})
