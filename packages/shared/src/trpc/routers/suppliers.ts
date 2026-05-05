import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, isNull, like, and, desc, asc, sql } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure } from '../init'
import { suppliers } from '../../schema/tables'
import { createSupplierSchema, updateSupplierSchema, paginationSchema } from '../../schema/validators'

export const suppliersRouter = router({
  list: protectedProcedure
    .input(paginationSchema)
    .query(async ({ ctx, input }) => {
      const { page, perPage, search, sortDir } = input
      const offset = (page - 1) * perPage
      // always apply soft-delete filter — do not drop it when a search term is present
      const where = and(
        isNull(suppliers.deletedAt),
        ctx.user.branchId !== null ? eq(suppliers.branchId, ctx.user.branchId) : undefined,
        search ? like(suppliers.name, `%${search}%`) : undefined,
      )
      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(suppliers).where(where)
          .orderBy(sortDir === 'asc' ? asc(suppliers.name) : desc(suppliers.name))
          .limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(suppliers).where(where),
      ])
      return { rows, total: countRows[0]?.count ?? 0, page, perPage }
    }),

  byId: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db.select().from(suppliers).where(and(
        eq(suppliers.id, input.id),
        isNull(suppliers.deletedAt),
        ctx.user.branchId !== null ? eq(suppliers.branchId, ctx.user.branchId) : undefined,
      )).limit(1)
      return row ?? null
    }),

  create: adminProcedure
    .input(createSupplierSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.branchId !== null && input.branchId !== undefined && input.branchId !== ctx.user.branchId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Cannot create suppliers for another branch' })
      }
      const [row] = await ctx.db.insert(suppliers).values({
        ...input,
        balance: input.openingBalance,
        branchId: input.branchId ?? ctx.user.branchId,
      }).returning()
      return row
    }),

  update: adminProcedure
    .input(updateSupplierSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      const [existing] = await ctx.db.select({ id: suppliers.id, openingBalance: suppliers.openingBalance }).from(suppliers).where(and(
        eq(suppliers.id, id),
        isNull(suppliers.deletedAt),
        ctx.user.branchId !== null ? eq(suppliers.branchId, ctx.user.branchId) : undefined,
      )).limit(1)
      if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Supplier not found' })
      if (ctx.user.branchId !== null && data.branchId !== undefined && data.branchId !== ctx.user.branchId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Cannot move suppliers to another branch' })
      }
      const updates: Record<string, unknown> = { ...data, updatedAt: new Date().toISOString() }
      if (data.openingBalance !== undefined) {
        const delta = data.openingBalance - existing.openingBalance
        updates.balance = sql`${suppliers.balance} + ${delta}`
      }
      await ctx.db.update(suppliers).set(updates).where(eq(suppliers.id, id))
      const [row] = await ctx.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1)
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(suppliers).set({ deletedAt: new Date().toISOString() }).where(and(
        eq(suppliers.id, input.id),
        ctx.user.branchId !== null ? eq(suppliers.branchId, ctx.user.branchId) : undefined,
      ))
      return { success: true }
    }),
})
