import { z } from 'zod'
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
      // MED-1: always apply soft-delete filter — do not drop it when a search term is present
      const where = and(isNull(suppliers.deletedAt), search ? like(suppliers.name, `%${search}%`) : undefined)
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
      const [row] = await ctx.db.select().from(suppliers).where(eq(suppliers.id, input.id)).limit(1)
      return row ?? null
    }),

  create: adminProcedure
    .input(createSupplierSchema)
    .mutation(async ({ ctx, input }) => {
      const [row] = await ctx.db.insert(suppliers).values(input).returning()
      return row
    }),

  update: adminProcedure
    .input(updateSupplierSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      await ctx.db.update(suppliers).set({ ...data, updatedAt: new Date().toISOString() }).where(eq(suppliers.id, id))
      const [row] = await ctx.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1)
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(suppliers).set({ deletedAt: new Date().toISOString() }).where(eq(suppliers.id, input.id))
      return { success: true }
    }),
})
