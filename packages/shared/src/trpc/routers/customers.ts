import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, isNull, like, and, desc, asc, sql, inArray } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure, requireFeature } from '../init'
import { customers } from '../../schema/tables'
import { createCustomerSchema, updateCustomerSchema, paginationSchema } from '../../schema/validators'

export const customersRouter = router({
  list: protectedProcedure
    .input(paginationSchema)
    .query(async ({ ctx, input }) => {
      const { page, perPage, search, sortDir } = input
      const offset = (page - 1) * perPage
      // always apply soft-delete filter — do not drop it when a search term is present
      const where = and(
        isNull(customers.deletedAt),
        ctx.user.branchId !== null ? eq(customers.branchId, ctx.user.branchId) : undefined,
        search ? like(customers.name, `%${search}%`) : undefined,
      )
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
      const [row] = await ctx.db.select().from(customers).where(and(
        eq(customers.id, input.id),
        isNull(customers.deletedAt),
        ctx.user.branchId !== null ? eq(customers.branchId, ctx.user.branchId) : undefined,
      )).limit(1)
      return row ?? null
    }),

  create: adminProcedure
    .input(createCustomerSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.branchId !== null && input.branchId !== undefined && input.branchId !== ctx.user.branchId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Cannot create customers for another branch' })
      }
      const [row] = await ctx.db.insert(customers).values({
        ...input,
        balance: input.openingBalance,
        branchId: input.branchId ?? ctx.user.branchId,
      }).returning()
      return row
    }),

  update: adminProcedure
    .input(updateCustomerSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      const [existing] = await ctx.db.select({ id: customers.id, openingBalance: customers.openingBalance }).from(customers).where(and(
        eq(customers.id, id),
        isNull(customers.deletedAt),
        ctx.user.branchId !== null ? eq(customers.branchId, ctx.user.branchId) : undefined,
      )).limit(1)
      if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Customer not found' })
      if (ctx.user.branchId !== null && data.branchId !== undefined && data.branchId !== ctx.user.branchId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Cannot move customers to another branch' })
      }
      const updates: Record<string, unknown> = { ...data, updatedAt: new Date().toISOString() }
      if (data.openingBalance !== undefined) {
        const delta = data.openingBalance - existing.openingBalance
        updates.balance = sql`${customers.balance} + ${delta}`
      }
      await ctx.db.update(customers).set(updates).where(eq(customers.id, id))
      const [row] = await ctx.db.select().from(customers).where(eq(customers.id, id)).limit(1)
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(customers).set({ deletedAt: new Date().toISOString() }).where(and(
        eq(customers.id, input.id),
        ctx.user.branchId !== null ? eq(customers.branchId, ctx.user.branchId) : undefined,
      ))
      return { success: true }
    }),

  /** Bulk import customers from parsed CSV rows; skips rows with a duplicate phone number */
  bulkImport: adminProcedure
    .use(requireFeature('csv-import'))
    // cap at 500 rows to prevent server overload
    .input(z.array(createCustomerSchema).max(500))
    .mutation(async ({ ctx, input }) => {
      let created = 0
      let skipped = 0
      const phones = [...new Set(input.map((item) => item.phone).filter((phone): phone is string => Boolean(phone)))]
      const existingRows = phones.length > 0
        ? await ctx.db
          .select({ phone: customers.phone })
          .from(customers)
          .where(and(
            inArray(customers.phone, phones),
            ctx.user!.branchId !== null ? eq(customers.branchId, ctx.user!.branchId) : undefined,
          ))
        : []
      const existingPhones = new Set(existingRows.map((row) => row.phone).filter(Boolean))
      const seenPhones = new Set<string>()
      for (const item of input) {
        if (item.phone && (existingPhones.has(item.phone) || seenPhones.has(item.phone))) { skipped++; continue }
        if (ctx.user!.branchId !== null && item.branchId !== undefined && item.branchId !== ctx.user!.branchId) {
          skipped++
          continue
        }
        await ctx.db.insert(customers).values({
          ...item,
          balance: item.openingBalance,
          branchId: item.branchId ?? ctx.user!.branchId,
        })
        if (item.phone) seenPhones.add(item.phone)
        created++
      }
      return { created, skipped, total: input.length }
    }),
})
