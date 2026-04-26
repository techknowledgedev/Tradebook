import { z } from 'zod'
import { eq, and, like, desc, sql, gte, lte } from 'drizzle-orm'
import { router, protectedProcedure } from '../init'
import { inventoryTransactions, products } from '../../schema/tables'
import { reportDateRangeSchema, paginationSchema } from '../../schema/validators'

export const inventoryRouter = router({
  transactions: protectedProcedure
    .input(paginationSchema.merge(z.object({ productId: z.number().int().positive().optional() })))
    .query(async ({ ctx, input }) => {
      const { page, perPage, productId } = input
      const offset = (page - 1) * perPage
      const where = productId ? eq(inventoryTransactions.productId, productId) : undefined
      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(inventoryTransactions).where(where)
          .orderBy(desc(inventoryTransactions.createdAt)).limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(inventoryTransactions).where(where),
      ])
      return { rows, total: countRows[0]?.count ?? 0 }
    }),

  lowStock: protectedProcedure.query(async ({ ctx }) => {
    // Products where quantity <= minStock
    return ctx.db.select().from(products)
      .where(sql`${products.quantity} <= ${products.minStock} AND ${products.deletedAt} IS NULL AND ${products.isActive} = 1`)
      .orderBy(products.quantity)
  }),
})
