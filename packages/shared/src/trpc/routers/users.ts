import { z } from 'zod'
import { eq, desc, sql } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure } from '../init'
import { users } from '../../schema/tables'
import { createUserSchema, updateUserSchema } from '../../schema/validators'
import bcrypt from 'bcryptjs'
const { hash } = bcrypt
import { TRPCError } from '@trpc/server'

export const usersRouter = router({
  list: adminProcedure.query(async ({ ctx }) => {
    return ctx.db.select({
      id:          users.id,
      username:    users.username,
      displayName: users.displayName,
      role:        users.role,
      branchId:    users.branchId,
      isActive:    users.isActive,
      lastLoginAt: users.lastLoginAt,
      createdAt:   users.createdAt,
    }).from(users).orderBy(users.displayName)
  }),

  create: adminProcedure
    .input(createUserSchema)
    .mutation(async ({ ctx, input }) => {
      const exists = await ctx.db.select({ id: users.id }).from(users).where(eq(users.username, input.username)).limit(1)
      if (exists.length) throw new TRPCError({ code: 'CONFLICT', message: 'Username already taken' })
      const passwordHash = await hash(input.password, 12)
      const [row] = await ctx.db.insert(users).values({ ...input, passwordHash }).returning({
        id: users.id, username: users.username, displayName: users.displayName,
        role: users.role, isActive: users.isActive,
      })
      return row
    }),

  update: adminProcedure
    .input(updateUserSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      await ctx.db.update(users).set({ ...data, updatedAt: new Date().toISOString() }).where(eq(users.id, id))
      const [row] = await ctx.db.select({ id: users.id, username: users.username, displayName: users.displayName, role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, id)).limit(1)
      return row
    }),

  resetPassword: adminProcedure
    .input(z.object({ id: z.number().int().positive(), newPassword: z.string().min(8) }))
    .mutation(async ({ ctx, input }) => {
      const passwordHash = await hash(input.newPassword, 12)
      await ctx.db.update(users).set({ passwordHash, version: sql`${users.version} + 1`, updatedAt: new Date().toISOString() }).where(eq(users.id, input.id))
      return { success: true }
    }),

  toggleActive: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (input.id === ctx.user.id) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot deactivate yourself' })
      await ctx.db.update(users).set({ isActive: sql`NOT ${users.isActive}`, updatedAt: new Date().toISOString() }).where(eq(users.id, input.id))
      return { success: true }
    }),
})
