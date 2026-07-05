import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, sql, and, inArray, isNull } from 'drizzle-orm'
import { randomUUID } from 'crypto'
import { router, protectedProcedure } from '../init'
import { saleReturns, saleReturnItems, saleInvoices, saleInvoiceItems, products, productStocks, inventoryTransactions, auditLogs } from '../../schema/tables'
import { createSaleReturnSchema } from '../../schema/validators'

export const saleReturnsRouter = router({
  /** List returns for a specific sale invoice */
  byInvoice: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      // fix N+1 — fetch all items in one query instead of one per return
      const returns = await ctx.db.select().from(saleReturns)
        .where(eq(saleReturns.invoiceId, input.invoiceId))
      if (returns.length === 0) return []
      const returnIds = returns.map(r => r.id)
      const allItems = await ctx.db.select().from(saleReturnItems)
        .where(inArray(saleReturnItems.returnId, returnIds))
      return returns.map(r => ({ ...r, items: allItems.filter(i => i.returnId === r.id) }))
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

      // verify original invoice exists and is not deleted
      const [origInvoice] = await ctx.db.select()
        .from(saleInvoices)
        .where(and(eq(saleInvoices.id, header.invoiceId), isNull(saleInvoices.deletedAt)))
        .limit(1)
      if (!origInvoice) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot return items from a cancelled or non-existent invoice' })
      }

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

      // wrap all writes in a transaction
      return ctx.db.transaction(async (tx) => {
        const [ret] = await tx.insert(saleReturns).values({
          ...header,
          returnNo:  `TEMP-${randomUUID()}`,
          total,
          status:    'processed',
          createdBy: ctx.user.id,
        }).returning()

        const returnNo = `RET-${String(ret!.id).padStart(5, '0')}`
        await tx.update(saleReturns).set({ returnNo }).where(eq(saleReturns.id, ret!.id))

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
        await tx.insert(saleReturnItems).values(lineValues)

        // atomic stock restoration — no read-then-write race condition
        for (const item of items) {
          if (item.productId) {
            const [updated] = await tx.update(products)
              .set({
                quantity:  sql`${products.quantity} + ${item.quantity}`,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(products.id, item.productId))
              .returning({ quantity: products.quantity, branchId: products.branchId })
            if (updated?.branchId !== null && updated?.branchId !== undefined) {
              await tx.insert(productStocks).values({
                productId: item.productId,
                branchId: updated.branchId,
                quantity: updated.quantity,
              }).onConflictDoUpdate({
                target: [productStocks.productId, productStocks.branchId],
                set: { quantity: updated.quantity, updatedAt: new Date().toISOString() },
              })
            }
            await tx.insert(inventoryTransactions).values({
              productId:     item.productId,
              type:          'return_in',
              referenceType: 'sale_return',
              referenceId:   ret!.id,
              quantity:      item.quantity,
              balanceAfter:  updated?.quantity ?? 0,
              unitCost:      item.unitPrice,
              createdBy:     ctx.user.id,
            })
          }
        }

        // only mark invoice as 'returned' if ALL items have been fully returned
        const allOriginalItems = await tx.select({ sku: saleInvoiceItems.sku, quantity: saleInvoiceItems.quantity })
          .from(saleInvoiceItems)
          .where(eq(saleInvoiceItems.invoiceId, header.invoiceId))
        const allReturnItems = await tx.select({ sku: saleReturnItems.sku, quantity: saleReturnItems.quantity })
          .from(saleReturnItems)
          .where(inArray(
            saleReturnItems.returnId,
            [...priorReturnIds, ret!.id],
          ))
        const totalOriginalQty = allOriginalItems.reduce((s, i) => s + i.quantity, 0)
        const totalReturnedQty = allReturnItems.reduce((s, i) => s + i.quantity, 0)
        const newStatus = totalReturnedQty >= totalOriginalQty ? 'returned' : origInvoice.status
        await tx.update(saleInvoices)
          .set({ status: newStatus, updatedAt: new Date().toISOString() })
          .where(eq(saleInvoices.id, header.invoiceId))

        // emit audit log entry
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '', action: 'create', entity: 'sale_return',
          entityId: ret!.id,
          newData: JSON.stringify({ returnNo, invoiceId: header.invoiceId, total }),
        })

        return { ...ret, returnNo }
      })
    }),
})
