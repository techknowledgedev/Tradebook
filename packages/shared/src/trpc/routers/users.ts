import { z } from 'zod'
import { eq, and, ne, sql } from 'drizzle-orm'
import { router, adminProcedure } from '../init'
import { users, userBranches } from '../../schema/tables'
import { createUserSchema, updateUserSchema } from '../../schema/validators'
import bcrypt from 'bcryptjs'
const { hash } = bcrypt
import { TRPCError } from '@trpc/server'
import type { AppDB } from '../context'

/**
 * Role hierarchy guard.
 * - owner  can manage every role (owner, admin, cashier, viewer)
 * - admin  can manage cashier + viewer only — cannot create/promote/demote admins or owners
 * This prevents horizontal/vertical privilege escalation by admin accounts.
 */
const PRIVILEGED_ROLES = new Set(['owner', 'admin'])

function assertCanManageRole(actorRole: string, targetRole: string | undefined | null): void {
  if (targetRole && PRIVILEGED_ROLES.has(targetRole) && actorRole !== 'owner') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Only an owner can manage owner or admin accounts' })
  }
}

async function assertNotLastOwner(db: AppDB, targetId: number): Promise<void> {
  const [target] = await db.select({ role: users.role }).from(users).where(eq(users.id, targetId)).limit(1)
  if (target?.role !== 'owner') return
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(users)
    .where(and(eq(users.role, 'owner'), eq(users.isActive, true), ne(users.id, targetId)))
  if ((row?.count ?? 0) === 0) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot demote or deactivate the last active owner' })
  }
}

export const usersRouter = router({
  list: adminProcedure.query(async ({ ctx }) => {
    const [rows, assignments] = await Promise.all([
      ctx.db.select({
        id:          users.id,
        username:    users.username,
        displayName: users.displayName,
        role:        users.role,
        branchId:    users.branchId,
        isActive:    users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt:   users.createdAt,
      }).from(users).orderBy(users.displayName),
      ctx.db.select().from(userBranches),
    ])
    const setsByUser = new Map<number, number[]>()
    for (const a of assignments) {
      const list = setsByUser.get(a.userId) ?? []
      list.push(a.branchId)
      setsByUser.set(a.userId, list)
    }
    return rows.map((r) => ({ ...r, branchIds: setsByUser.get(r.id) ?? [] }))
  }),

  create: adminProcedure
    .input(createUserSchema)
    .mutation(async ({ ctx, input }) => {
      assertCanManageRole(ctx.user.role, input.role)
      const exists = await ctx.db.select({ id: users.id }).from(users).where(eq(users.username, input.username)).limit(1)
      if (exists.length) throw new TRPCError({ code: 'CONFLICT', message: 'Username already taken' })
      const passwordHash = await hash(input.password, 12)
      const { branchIds, ...userData } = input
      // Multi-branch set: primary/active branch defaults to the first of the set
      const branchId = branchIds?.length ? (userData.branchId && branchIds.includes(userData.branchId) ? userData.branchId : branchIds[0]) : userData.branchId
      const [row] = await ctx.db.insert(users).values({ ...userData, branchId, passwordHash }).returning({
        id: users.id, username: users.username, displayName: users.displayName,
        role: users.role, isActive: users.isActive,
      })
      if (branchIds?.length) {
        await ctx.db.insert(userBranches).values(branchIds.map((b) => ({ userId: row!.id, branchId: b })))
      }
      return row
    }),

  update: adminProcedure
    .input(updateUserSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      const [target] = await ctx.db.select({ role: users.role }).from(users).where(eq(users.id, id)).limit(1)
      if (!target) throw new TRPCError({ code: 'NOT_FOUND', message: 'User not found' })
      // Guard both the target's current role and the requested new role
      assertCanManageRole(ctx.user.role, target.role)
      assertCanManageRole(ctx.user.role, data.role)
      if (id === ctx.user.id && data.role !== undefined && data.role !== ctx.user.role) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot change your own role' })
      }
      if (data.role !== undefined && data.role !== 'owner') await assertNotLastOwner(ctx.db, id)
      const { branchIds, ...userData } = data
      if (branchIds !== undefined) {
        // Replace the allowed-branch set; keep the active branch inside it
        await ctx.db.delete(userBranches).where(eq(userBranches.userId, id))
        if (branchIds.length) {
          await ctx.db.insert(userBranches).values(branchIds.map((b) => ({ userId: id, branchId: b })))
          if (userData.branchId === undefined || userData.branchId === null || !branchIds.includes(userData.branchId)) {
            userData.branchId = branchIds[0]
          }
        }
      }
      await ctx.db.update(users).set({ ...userData, updatedAt: new Date().toISOString() }).where(eq(users.id, id))
      const [row] = await ctx.db.select({ id: users.id, username: users.username, displayName: users.displayName, role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, id)).limit(1)
      return row
    }),

  resetPassword: adminProcedure
    .input(z.object({ id: z.number().int().positive(), newPassword: z.string().min(8) }))
    .mutation(async ({ ctx, input }) => {
      const [target] = await ctx.db.select({ role: users.role }).from(users).where(eq(users.id, input.id)).limit(1)
      if (!target) throw new TRPCError({ code: 'NOT_FOUND', message: 'User not found' })
      assertCanManageRole(ctx.user.role, target.role)
      const passwordHash = await hash(input.newPassword, 12)
      await ctx.db.update(users).set({ passwordHash, version: sql`${users.version} + 1`, updatedAt: new Date().toISOString() }).where(eq(users.id, input.id))
      return { success: true }
    }),

  toggleActive: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (input.id === ctx.user.id) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot deactivate yourself' })
      const [target] = await ctx.db.select({ role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, input.id)).limit(1)
      if (!target) throw new TRPCError({ code: 'NOT_FOUND', message: 'User not found' })
      assertCanManageRole(ctx.user.role, target.role)
      if (target.isActive) await assertNotLastOwner(ctx.db, input.id)
      await ctx.db.update(users).set({ isActive: sql`NOT ${users.isActive}`, updatedAt: new Date().toISOString() }).where(eq(users.id, input.id))
      return { success: true }
    }),
})
