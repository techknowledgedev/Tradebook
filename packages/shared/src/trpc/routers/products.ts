import { z } from 'zod'
import { eq, and, isNull, like, desc, asc, sql } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure, requireFeature } from '../init'
import { products, categories, inventoryTransactions } from '../../schema/tables'
import { createProductSchema, updateProductSchema, paginationSchema, inventoryAdjustmentSchema } from '../../schema/validators'

export const productsRouter = router({
  list: protectedProcedure
    .input(paginationSchema)
    .query(async ({ ctx, input }) => {
      const { page, perPage, search, sortBy, sortDir } = input
      const offset = (page - 1) * perPage
      const orderFn = sortDir === 'asc' ? asc : desc
      const col = products.createdAt

      const where = and(
        isNull(products.deletedAt),
        search
          ? like(products.name, `%${search}%`)
          : undefined,
      )

      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(products).where(where).orderBy(orderFn(col as Parameters<typeof orderFn>[0])).limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(products).where(where),
      ])
      const count = countRows[0]?.count ?? 0
      return { rows, total: count, page, perPage }
    }),

  byId: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db.select().from(products).where(eq(products.id, input.id)).limit(1)
      return row ?? null
    }),

  create: adminProcedure
    .input(createProductSchema)
    .mutation(async ({ ctx, input }) => {
      const barcode = input.barcode?.trim() || undefined
      const [row] = await ctx.db.insert(products).values({ ...input, barcode, createdBy: ctx.user.id }).returning()
      return row
    }),

  update: adminProcedure
    .input(updateProductSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      const barcode = data.barcode !== undefined ? (data.barcode?.trim() || undefined) : undefined
      await ctx.db.update(products).set({ ...data, barcode, updatedAt: new Date().toISOString() }).where(eq(products.id, id))
      const [row] = await ctx.db.select().from(products).where(eq(products.id, id)).limit(1)
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(products).set({ deletedAt: new Date().toISOString() }).where(eq(products.id, input.id))
      return { success: true }
    }),

  adjust: adminProcedure
    .input(inventoryAdjustmentSchema)
    .mutation(async ({ ctx, input }) => {
      const [product] = await ctx.db.select({ quantity: products.quantity }).from(products).where(eq(products.id, input.productId)).limit(1)
      if (!product) throw new Error('Product not found')
      const delta    = input.type === 'adjustment_in' ? input.quantity : -input.quantity
      const newQty   = product.quantity + delta
      await ctx.db.update(products).set({ quantity: newQty, updatedAt: new Date().toISOString() }).where(eq(products.id, input.productId))
      await ctx.db.insert(inventoryTransactions).values({
        productId:    input.productId,
        type:         input.type,
        quantity:     delta,
        balanceAfter: newQty,
        notes:        input.notes,
        createdBy:    ctx.user.id,
      })
      return { success: true, quantity: newQty }
    }),

  /** Auto-generate next available SKU: prefix + zero-padded sequential number */
  nextSku: protectedProcedure
    .input(z.object({ prefix: z.string().min(1).max(10).default('SKU') }))
    .query(async ({ ctx, input }) => {
      const [last] = await ctx.db
        .select({ sku: products.sku })
        .from(products)
        .where(and(isNull(products.deletedAt), like(products.sku, `${input.prefix}-%`)))
        .orderBy(desc(products.id))
        .limit(1)
      if (!last) return `${input.prefix}-001`
      const match = last.sku.match(/(\d+)$/)
      const next  = match ? parseInt(match[1]!, 10) + 1 : 1
      return `${input.prefix}-${String(next).padStart(3, '0')}`
    }),

  /** Find a product by its barcode string (premium: barcode feature required) */
  findByBarcode: protectedProcedure
    .use(requireFeature('barcode'))
    .input(z.string().min(1))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db
        .select()
        .from(products)
        .where(and(isNull(products.deletedAt), eq(products.barcode, input)))
        .limit(1)
      return row ?? null
    }),

  /** Bulk import products from parsed CSV rows; skips existing SKUs */
  bulkImport: adminProcedure
    .use(requireFeature('csv-import'))
    // MED-10: cap at 500 rows to prevent server overload
    .input(z.array(createProductSchema).max(500))
    .mutation(async ({ ctx, input }) => {
      let created = 0
      let skipped = 0
      for (const item of input) {
        const [existing] = await ctx.db
          .select({ id: products.id })
          .from(products)
          .where(eq(products.sku, item.sku))
          .limit(1)
        if (existing) { skipped++; continue }
        const barcode = item.barcode?.trim() || undefined
        await ctx.db.insert(products).values({ ...item, barcode, createdBy: ctx.user!.id })
        created++
      }
      return { created, skipped, total: input.length }
    }),
})
