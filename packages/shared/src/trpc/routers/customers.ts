import { z } from 'zod'
import { eq, isNull, like, and, desc, asc, sql } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure, requireFeature } from '../init'
import { customers } from '../../schema/tables'
import { createCustomerSchema, updateCustomerSchema, paginationSchema } from '../../schema/validators'

export const customersRouter = router({
  list: protectedProcedure
    .input(paginationSchema)
    .query(async ({ ctx, input }) => {
      const { page, perPage, search, sortDir } = input
      const offset = (page - 1) * perPage
      // MED-1: always apply soft-delete filter — do not drop it when a search term is present
      const where = and(isNull(customers.deletedAt), search ? like(customers.name, `%${search}%`) : undefined)
      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(customers).where(where)
          .orderBy(sortDir === 'asc' ? asc(customers.name) : desc(customers.name))
          .limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(customers).where(where),
      ])
      return { rows, total: countRows[0]?.count ?? 0, page, perPage }
    }),

  byId: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db.select().from(customers).where(eq(customers.id, input.id)).limit(1)
      return row ?? null
    }),

  create: adminProcedure
    .input(createCustomerSchema)
    .mutation(async ({ ctx, input }) => {
      const [row] = await ctx.db.insert(customers).values(input).returning()
      return row
    }),

  update: adminProcedure
    .input(updateCustomerSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      await ctx.db.update(customers).set({ ...data, updatedAt: new Date().toISOString() }).where(eq(customers.id, id))
      const [row] = await ctx.db.select().from(customers).where(eq(customers.id, id)).limit(1)
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(customers).set({ deletedAt: new Date().toISOString() }).where(eq(customers.id, input.id))
      return { success: true }
    }),

  /** Bulk import customers from parsed CSV rows; skips rows with a duplicate phone number */
  bulkImport: adminProcedure
    .use(requireFeature('csv-import'))
    // MED-10: cap at 500 rows to prevent server overload
    .input(z.array(createCustomerSchema).max(500))
    .mutation(async ({ ctx, input }) => {
      let created = 0
      let skipped = 0
      for (const item of input) {
        if (item.phone) {
          const [existing] = await ctx.db
            .select({ id: customers.id })
            .from(customers)
            .where(eq(customers.phone, item.phone))
            .limit(1)
          if (existing) { skipped++; continue }
        }
        await ctx.db.insert(customers).values(item)
        created++
      }
      return { created, skipped, total: input.length }
    }),
})
