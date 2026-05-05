import { z } from 'zod'
import { eq, and, like, desc, sql, gte, lte } from 'drizzle-orm'
import { router, protectedProcedure } from '../init'
import { inventoryTransactions, products, productStocks } from '../../schema/tables'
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
    if (ctx.user.branchId !== null) {
      return ctx.db.select({
        id: products.id,
        sku: products.sku,
        barcode: products.barcode,
        name: products.name,
        nameUrdu: products.nameUrdu,
        description: products.description,
        categoryId: products.categoryId,
        unit: products.unit,
        costPrice: products.costPrice,
        sellingPrice: products.sellingPrice,
        wholesalePrice: products.wholesalePrice,
        mrp: products.mrp,
        taxRate: products.taxRate,
        quantity: productStocks.quantity,
        reservedQty: productStocks.reservedQty,
        minStock: productStocks.minStock,
        maxStock: productStocks.maxStock,
        location: productStocks.location,
        hsnCode: products.hsnCode,
        image: products.image,
        isActive: products.isActive,
        deletedAt: products.deletedAt,
        version: products.version,
        createdBy: products.createdBy,
        branchId: productStocks.branchId,
        createdAt: products.createdAt,
        updatedAt: productStocks.updatedAt,
      }).from(productStocks)
        .innerJoin(products, eq(productStocks.productId, products.id))
        .where(and(
          eq(productStocks.branchId, ctx.user.branchId),
          sql`${productStocks.quantity} <= ${productStocks.minStock}`,
          sql`${products.deletedAt} IS NULL`,
          sql`${products.isActive} = 1`,
        ))
        .orderBy(productStocks.quantity)
    }

    return ctx.db.select().from(products)
      .where(sql`${products.quantity} <= ${products.minStock} AND ${products.deletedAt} IS NULL AND ${products.isActive} = 1`)
      .orderBy(products.quantity)
  }),
})
