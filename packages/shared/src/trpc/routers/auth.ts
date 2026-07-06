import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import bcrypt from 'bcryptjs'
const { compare, hash } = bcrypt
import { eq, sql } from 'drizzle-orm'
import { router, publicProcedure, protectedProcedure } from '../init'
import { users, userBranches, branches } from '../../schema/tables'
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

      // Multi-branch managers: load the allowed set; the active branch must
      // always be inside it (fall back to the first allowed branch)
      const assigned = await ctx.db.select({ branchId: userBranches.branchId })
        .from(userBranches).where(eq(userBranches.userId, user.id))
      const branchIds = assigned.map((a) => a.branchId)
      const activeBranchId = branchIds.length
        ? (user.branchId !== null && branchIds.includes(user.branchId) ? user.branchId : branchIds[0]!)
        : user.branchId

      const authUser = {
        id:          user.id,
        username:    user.username,
        displayName: user.displayName,
        role:        user.role as 'owner' | 'admin' | 'cashier' | 'viewer',
        branchId:    activeBranchId,
        ...(branchIds.length ? { branchIds } : {}),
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

  /**
   * Switch the session's ACTIVE branch.
   * - Users with a user_branches set may switch only within that set.
   * - Unrestricted users (no set, no fixed branch) may focus any branch or null (all).
   * - Single-branch users cannot switch.
   * Returns a fresh session token carrying the new active branch.
   */
  switchBranch: protectedProcedure
    .input(z.object({ branchId: z.number().int().positive().nullable() }))
    .mutation(async ({ ctx, input }) => {
      const assigned = await ctx.db.select({ branchId: userBranches.branchId })
        .from(userBranches).where(eq(userBranches.userId, ctx.user.id))
      const branchIds = assigned.map((a) => a.branchId)

      if (branchIds.length > 0) {
        if (input.branchId === null || !branchIds.includes(input.branchId)) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'You are not assigned to that branch' })
        }
      } else {
        // no set: only unrestricted users may move around
        const [row] = await ctx.db.select({ branchId: users.branchId }).from(users)
          .where(eq(users.id, ctx.user.id)).limit(1)
        if (row?.branchId !== null && row?.branchId !== undefined) {
          throw new TRPCError({ code: 'FORBIDDEN', message: 'Your account is fixed to a single branch' })
        }
      }

      if (input.branchId !== null) {
        const [branch] = await ctx.db.select({ id: branches.id, isActive: branches.isActive })
          .from(branches).where(eq(branches.id, input.branchId)).limit(1)
        if (!branch || !branch.isActive) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Branch not found or inactive' })
        }
      }

      const authUser = {
        ...ctx.user,
        branchId: input.branchId,
        ...(branchIds.length ? { branchIds } : {}),
      }
      const token = await ctx.createSession(authUser)
      return { user: authUser, token }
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
