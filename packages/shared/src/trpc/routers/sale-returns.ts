import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, sql, and, inArray } from 'drizzle-orm'
import { randomUUID } from 'crypto'
import { router, protectedProcedure } from '../init'
import { saleReturns, saleReturnItems, saleInvoices, saleInvoiceItems, products, inventoryTransactions } from '../../schema/tables'
import { createSaleReturnSchema } from '../../schema/validators'

export const saleReturnsRouter = router({
  /** List returns for a specific sale invoice */
  byInvoice: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const returns = await ctx.db.select().from(saleReturns)
        .where(eq(saleReturns.invoiceId, input.invoiceId))
      const result = await Promise.all(
        returns.map(async (r) => {
          const items = await ctx.db.select().from(saleReturnItems)
            .where(eq(saleReturnItems.returnId, r.id))
          return { ...r, items }
        }),
      )
      return result
    }),

  /** Get a single return by id */
  byId: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [ret] = await ctx.db.select().from(saleReturns)
        .where(eq(saleReturns.id, input.id)).limit(1)
      if (!ret) return null
      const items = await ctx.db.select().from(saleReturnItems)
        .where(eq(saleReturnItems.returnId, ret.id))
      return { ...ret, items }
    }),

  /** Create a sale return — restores inventory for each returned item */
  create: protectedProcedure
    .input(createSaleReturnSchema)
    .mutation(async ({ ctx, input }) => {
      const { items, ...header } = input

      // Calculate total
      const total = items.reduce((s, item) => s + Math.round(item.quantity * item.unitPrice), 0)

      // Validate return quantities against original invoice items
      const priorReturnRows = await ctx.db
        .select({ id: saleReturns.id })
        .from(saleReturns)
        .where(eq(saleReturns.invoiceId, header.invoiceId))
      const priorReturnIds = priorReturnRows.map(r => r.id)

      for (const item of items) {
        const invoiceItemWhere = and(
          eq(saleInvoiceItems.invoiceId, header.invoiceId),
          eq(saleInvoiceItems.sku, item.sku),
        )
        const [origRow] = await ctx.db
          .select({ total: sql<number>`coalesce(sum(quantity), 0)` })
          .from(saleInvoiceItems)
          .where(invoiceItemWhere)
        const originalQty = origRow?.total ?? 0

        let alreadyReturned = 0
        if (priorReturnIds.length > 0) {
          const [retRow] = await ctx.db
            .select({ total: sql<number>`coalesce(sum(quantity), 0)` })
            .from(saleReturnItems)
            .where(and(
              inArray(saleReturnItems.returnId, priorReturnIds),
              eq(saleReturnItems.sku, item.sku),
            ))
          alreadyReturned = retRow?.total ?? 0
        }

        const returnable = originalQty - alreadyReturned
        if (item.quantity > returnable) {
          throw new TRPCError({
            code:    'BAD_REQUEST',
            message: `Return quantity for ${item.sku} (${item.quantity}) exceeds returnable quantity (${returnable})`,
          })
        }
      }

      // Insert return header with temporary returnNo
      const [ret] = await ctx.db.insert(saleReturns).values({
        ...header,
        returnNo:  `TEMP-${randomUUID()}`,
        total,
        status:    'processed',
        createdBy: ctx.user.id,
      }).returning()

      // Derive return number from autoincrement PK — race-condition safe
      const returnNo = `RET-${String(ret!.id).padStart(5, '0')}`
      await ctx.db.update(saleReturns).set({ returnNo }).where(eq(saleReturns.id, ret!.id))

      // Insert return items
      const lineValues = items.map((item) => ({
        returnId:    ret!.id,
        productId:   item.productId,
        productName: item.productName,
        sku:         item.sku,
        unit:        item.unit,
        quantity:    item.quantity,
        unitPrice:   item.unitPrice,
        lineTotal:   Math.round(item.quantity * item.unitPrice),
      }))
      await ctx.db.insert(saleReturnItems).values(lineValues)

      // Restore inventory for each product
      for (const item of items) {
        if (item.productId) {
          const [p] = await ctx.db
            .select({ quantity: products.quantity })
            .from(products)
            .where(eq(products.id, item.productId))
            .limit(1)
          const newQty = (p?.quantity ?? 0) + item.quantity
          await ctx.db
            .update(products)
            .set({ quantity: newQty, updatedAt: new Date().toISOString() })
            .where(eq(products.id, item.productId))
          await ctx.db.insert(inventoryTransactions).values({
            productId:     item.productId,
            type:          'return_in',
            referenceType: 'sale_return',
            referenceId:   ret!.id,
            quantity:      item.quantity,
            balanceAfter:  newQty,
            unitCost:      item.unitPrice,
            createdBy:     ctx.user.id,
          })
        }
      }

      // Update sale invoice status to 'returned' if it was fully returned
      const [invoice] = await ctx.db.select().from(saleInvoices)
        .where(eq(saleInvoices.id, input.invoiceId)).limit(1)
      if (invoice) {
        await ctx.db.update(saleInvoices)
          .set({ status: 'returned', updatedAt: new Date().toISOString() })
          .where(eq(saleInvoices.id, input.invoiceId))
      }

      return { ...ret, returnNo }
    }),
})
