import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, and, isNull, like, desc, asc, sql, inArray } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure, requireFeature } from '../init'
import { products, categories, inventoryTransactions, productStocks } from '../../schema/tables'
import { createProductSchema, updateProductSchema, paginationSchema, inventoryAdjustmentSchema } from '../../schema/validators'

const productListColumns = {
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
  quantity: products.quantity,
  reservedQty: products.reservedQty,
  minStock: products.minStock,
  maxStock: products.maxStock,
  location: products.location,
  hsnCode: products.hsnCode,
  isActive: products.isActive,
  deletedAt: products.deletedAt,
  version: products.version,
  createdBy: products.createdBy,
  branchId: products.branchId,
  createdAt: products.createdAt,
  updatedAt: products.updatedAt,
}

export const productsRouter = router({
  list: protectedProcedure
    .input(paginationSchema)
    .query(async ({ ctx, input }) => {
      const { page, perPage, search, sortBy, sortDir } = input
      const offset = (page - 1) * perPage
      const orderFn = sortDir === 'asc' ? asc : desc
      const col = products.createdAt

      if (ctx.user.branchId !== null) {
        const where = and(
          eq(productStocks.branchId, ctx.user.branchId),
          isNull(products.deletedAt),
          search ? like(products.name, `%${search}%`) : undefined,
        )
        const [rows, countRows] = await Promise.all([
          ctx.db.select({
            ...productListColumns,
            quantity: productStocks.quantity,
            reservedQty: productStocks.reservedQty,
            minStock: productStocks.minStock,
            maxStock: productStocks.maxStock,
            location: productStocks.location,
            branchId: productStocks.branchId,
          }).from(productStocks)
            .innerJoin(products, eq(productStocks.productId, products.id))
            .where(where)
            .orderBy(orderFn(col as Parameters<typeof orderFn>[0]))
            .limit(perPage).offset(offset),
          ctx.db.select({ count: sql<number>`count(*)` }).from(productStocks)
            .innerJoin(products, eq(productStocks.productId, products.id))
            .where(where),
        ])
        const count = countRows[0]?.count ?? 0
        return { rows, total: count, page, perPage }
      }

      const where = and(
        isNull(products.deletedAt),
        search
          ? like(products.name, `%${search}%`)
          : undefined,
      )

      const [rows, countRows] = await Promise.all([
        ctx.db.select(productListColumns).from(products).where(where).orderBy(orderFn(col as Parameters<typeof orderFn>[0])).limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(products).where(where),
      ])
      const count = countRows[0]?.count ?? 0
      return { rows, total: count, page, perPage }
    }),

  byId: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db.select().from(products).where(and(
        eq(products.id, input.id),
        isNull(products.deletedAt),
        ctx.user.branchId !== null ? eq(products.branchId, ctx.user.branchId) : undefined,
      )).limit(1)
      return row ?? null
    }),

  create: adminProcedure
    .input(createProductSchema)
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.branchId !== null && input.branchId !== undefined && input.branchId !== ctx.user.branchId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Cannot create products for another branch' })
      }
      const barcode = input.barcode?.trim() || undefined
      const [row] = await ctx.db.insert(products).values({
        ...input,
        branchId: input.branchId ?? ctx.user.branchId,
        barcode,
        createdBy: ctx.user.id,
      }).returning()
      if (row?.branchId !== null) {
        await ctx.db.insert(productStocks).values({
          productId: row!.id,
          branchId: row!.branchId!,
          quantity: row!.quantity,
          reservedQty: row!.reservedQty,
          minStock: row!.minStock,
          maxStock: row!.maxStock,
          location: row!.location,
        }).onConflictDoUpdate({
          target: [productStocks.productId, productStocks.branchId],
          set: {
            quantity: row!.quantity,
            reservedQty: row!.reservedQty,
            minStock: row!.minStock,
            maxStock: row!.maxStock,
            location: row!.location,
            updatedAt: new Date().toISOString(),
          },
        })
      }
      return row
    }),

  update: adminProcedure
    .input(updateProductSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input
      const [existing] = await ctx.db.select({ id: products.id }).from(products).where(and(
        eq(products.id, id),
        isNull(products.deletedAt),
        ctx.user.branchId !== null ? eq(products.branchId, ctx.user.branchId) : undefined,
      )).limit(1)
      if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Product not found' })
      if (ctx.user.branchId !== null && data.branchId !== undefined && data.branchId !== ctx.user.branchId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Cannot move products to another branch' })
      }
      const barcode = data.barcode !== undefined ? (data.barcode?.trim() || undefined) : undefined
      await ctx.db.update(products).set({ ...data, barcode, updatedAt: new Date().toISOString() }).where(eq(products.id, id))
      const [row] = await ctx.db.select().from(products).where(eq(products.id, id)).limit(1)
      return row
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(products).set({ deletedAt: new Date().toISOString() }).where(and(
        eq(products.id, input.id),
        ctx.user.branchId !== null ? eq(products.branchId, ctx.user.branchId) : undefined,
      ))
      return { success: true }
    }),

  adjust: adminProcedure
    .input(inventoryAdjustmentSchema)
    .mutation(async ({ ctx, input }) => {
      const [product] = await ctx.db.select({ quantity: products.quantity, branchId: products.branchId }).from(products).where(and(
        eq(products.id, input.productId),
        isNull(products.deletedAt),
        ctx.user.branchId !== null ? eq(products.branchId, ctx.user.branchId) : undefined,
      )).limit(1)
      if (!product) throw new Error('Product not found')
      const delta    = input.type === 'adjustment_in' ? input.quantity : -input.quantity
      const newQty   = product.quantity + delta
      await ctx.db.update(products).set({ quantity: newQty, updatedAt: new Date().toISOString() }).where(eq(products.id, input.productId))
      if (product.branchId !== null) {
        await ctx.db.insert(productStocks).values({
          productId: input.productId,
          branchId: product.branchId,
          quantity: newQty,
        }).onConflictDoUpdate({
          target: [productStocks.productId, productStocks.branchId],
          set: { quantity: newQty, updatedAt: new Date().toISOString() },
        })
      }
      await ctx.db.insert(inventoryTransactions).values({
        productId:    input.productId,
        type:         input.type,
        quantity:     delta,
        balanceAfter: newQty,
        notes:        input.notes,
        branchId:     ctx.user.branchId,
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
        .where(and(
          isNull(products.deletedAt),
          like(products.sku, `${input.prefix}-%`),
          ctx.user.branchId !== null ? eq(products.branchId, ctx.user.branchId) : undefined,
        ))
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
        .where(and(
          isNull(products.deletedAt),
          eq(products.barcode, input),
          ctx.user!.branchId !== null ? eq(products.branchId, ctx.user!.branchId) : undefined,
        ))
        .limit(1)
      return row ?? null
    }),

  /** Bulk import products from parsed CSV rows; skips existing SKUs */
  bulkImport: adminProcedure
    .use(requireFeature('csv-import'))
    // cap at 500 rows to prevent server overload
    .input(z.array(createProductSchema).max(500))
    .mutation(async ({ ctx, input }) => {
      let created = 0
      let skipped = 0
      const skus = [...new Set(input.map((item) => item.sku).filter(Boolean))]
      const existingRows = skus.length > 0
        ? await ctx.db.select({ sku: products.sku }).from(products).where(inArray(products.sku, skus))
        : []
      const existingSkus = new Set(existingRows.map((row) => row.sku))
      const seenSkus = new Set<string>()
      for (const item of input) {
        if (existingSkus.has(item.sku) || seenSkus.has(item.sku)) { skipped++; continue }
        const barcode = item.barcode?.trim() || undefined
        await ctx.db.insert(products).values({
          ...item,
          branchId: item.branchId ?? ctx.user!.branchId,
          barcode,
          createdBy: ctx.user!.id,
        }).returning().then(async ([row]) => {
          if (row?.branchId !== null) {
            await ctx.db.insert(productStocks).values({
              productId: row!.id,
              branchId: row!.branchId!,
              quantity: row!.quantity,
              reservedQty: row!.reservedQty,
              minStock: row!.minStock,
              maxStock: row!.maxStock,
              location: row!.location,
            }).onConflictDoNothing()
          }
        })
        seenSkus.add(item.sku)
        created++
      }
      return { created, skipped, total: input.length }
    }),
})
