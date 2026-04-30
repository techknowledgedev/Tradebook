import { z } from 'zod'
import { eq, and, isNull, like, desc, sql } from 'drizzle-orm'
import { TRPCError } from '@trpc/server'
import { randomUUID } from 'crypto'
import { router, protectedProcedure } from '../init'
import {
  purchaseInvoices, purchaseInvoiceItems,
  products, payments, inventoryTransactions, auditLogs,
} from '../../schema/tables'
import {
  createPurchaseInvoiceSchema, updatePurchaseInvoiceSchema, paginationSchema,
} from '../../schema/validators'
import { applyDiscount, calcLineTotals } from '../../utils/money'

export const purchaseInvoicesRouter = router({
  list: protectedProcedure
    .input(paginationSchema.extend({ supplierId: z.number().int().positive().optional() }))
    .query(async ({ ctx, input }) => {
      const { page, perPage, sortDir, supplierId } = input
      const offset = (page - 1) * perPage
      const conditions = [isNull(purchaseInvoices.deletedAt)]
      if (supplierId) conditions.push(eq(purchaseInvoices.supplierId, supplierId))
      // HIGH-1: branch isolation
      if (ctx.user.branchId !== null) conditions.push(eq(purchaseInvoices.branchId, ctx.user.branchId))
      const where = and(...conditions)
      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(purchaseInvoices)
          .where(where)
          .orderBy(sortDir === 'asc' ? purchaseInvoices.invoiceDate : desc(purchaseInvoices.invoiceDate))
          .limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(purchaseInvoices).where(where),
      ])
      return { rows, total: countRows[0]?.count ?? 0, page, perPage }
    }),

  byId: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      // MED-2: exclude soft-deleted invoices
      const [invoice] = await ctx.db.select().from(purchaseInvoices)
        .where(and(eq(purchaseInvoices.id, input.id), isNull(purchaseInvoices.deletedAt))).limit(1)
      if (!invoice) return null
      const items = await ctx.db.select().from(purchaseInvoiceItems)
        .where(eq(purchaseInvoiceItems.invoiceId, input.id))
        .orderBy(purchaseInvoiceItems.sortOrder)
      return { ...invoice, items }
    }),

  create: protectedProcedure
    .input(createPurchaseInvoiceSchema)
    .mutation(async ({ ctx, input }) => {
      const { items, amountPaid, paymentMethod, ...header } = input
      const lineItems = items.map((item, i) => calcLineTotals(item, 'purchase', i))
      // subtotal = sum of net pre-tax amounts (after per-line discounts, before invoice-level discount)
      const subtotal = lineItems.reduce((s, l) => s + l.lineTotal - l.taxAmount, 0)
      const { discountAmount } = applyDiscount(subtotal, header.discountType, header.discountValue)
      const taxAmount = lineItems.reduce((s, l) => s + l.taxAmount, 0)
      const total = subtotal - discountAmount + taxAmount + (header.shippingCost ?? 0)

      const status = amountPaid >= total ? 'paid' : amountPaid > 0 ? 'partial' : 'confirmed'

      // CRIT-1: wrap entire multi-table write in a transaction
      return ctx.db.transaction(async (tx) => {
        const [invoice] = await tx.insert(purchaseInvoices).values({
          ...header,
          invoiceNo:     `TEMP-${randomUUID()}`,
          subtotal, discountAmount, taxAmount, total, amountPaid,
          status,
          createdBy: ctx.user.id,
        }).returning()

        const invoiceNo = `PO-${String(invoice!.id).padStart(5, '0')}`
        await tx.update(purchaseInvoices).set({ invoiceNo }).where(eq(purchaseInvoices.id, invoice!.id))

        await tx.insert(purchaseInvoiceItems).values(
          lineItems.map(l => ({
            invoiceId:      invoice!.id,
            productId:      l.productId,
            productName:    l.productName,
            sku:            l.sku,
            unit:           l.unit,
            quantity:       l.quantity,
            costPrice:      l.costPrice ?? 0,
            discountAmount: l.discountAmount,
            taxRate:        l.taxRate,
            taxAmount:      l.taxAmount,
            lineTotal:      l.lineTotal,
            sortOrder:      l.sortOrder,
          })),
        )

        // CRIT-2: atomic stock addition — no read-then-write race condition
        for (const l of lineItems) {
          if (l.productId) {
            const [updated] = await tx.update(products)
              .set({
                quantity:  sql`${products.quantity} + ${l.quantity}`,
                costPrice: l.costPrice ?? 0,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(products.id, l.productId))
              .returning({ quantity: products.quantity })
            await tx.insert(inventoryTransactions).values({
              productId: l.productId, type: 'purchase', referenceType: 'purchase_invoice',
              referenceId: invoice!.id, quantity: l.quantity,
              balanceAfter: updated?.quantity ?? 0,
              unitCost: l.costPrice ?? 0, createdBy: ctx.user.id,
            })
          }
        }

        if (amountPaid > 0) {
          await tx.insert(payments).values({
            referenceType: 'purchase', referenceId: invoice!.id,
            amount: amountPaid, method: paymentMethod,
            paidAt: new Date().toISOString(), createdBy: ctx.user.id,
          })
        }

        // MED-5: emit audit log entry
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, action: 'create', entity: 'purchase_invoice',
          entityId: invoice!.id,
          newData: JSON.stringify({ invoiceNo, total, status }),
        })

        return { ...invoice!, invoiceNo }
      })
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      // CRIT-1 + CRIT-3: transaction + stock reversal before soft-delete
      return ctx.db.transaction(async (tx) => {
        const [existing] = await tx.select().from(purchaseInvoices)
          .where(and(eq(purchaseInvoices.id, input.id), isNull(purchaseInvoices.deletedAt)))
          .limit(1)
        if (!existing) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Invoice not found or already deleted' })
        }

        // Reverse inventory additions made by the purchase
        const lineItems = await tx.select().from(purchaseInvoiceItems)
          .where(eq(purchaseInvoiceItems.invoiceId, input.id))
        for (const item of lineItems) {
          if (item.productId) {
            const [updated] = await tx.update(products)
              .set({
                quantity:  sql`${products.quantity} - ${item.quantity}`,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(products.id, item.productId))
              .returning({ quantity: products.quantity })
            await tx.insert(inventoryTransactions).values({
              productId: item.productId, type: 'purchase_void', referenceType: 'purchase_invoice',
              referenceId: input.id, quantity: -item.quantity,
              balanceAfter: updated?.quantity ?? 0,
              unitCost: item.costPrice, createdBy: ctx.user.id,
            })
          }
        }

        await tx.update(purchaseInvoices)
          .set({ deletedAt: new Date().toISOString(), status: 'cancelled' })
          .where(eq(purchaseInvoices.id, input.id))

        // MED-5: emit audit log entry
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, action: 'delete', entity: 'purchase_invoice',
          entityId: input.id,
          oldData: JSON.stringify({ invoiceNo: existing.invoiceNo, total: existing.total }),
        })

        return { success: true }
      })
    }),

  update: protectedProcedure
    .input(updatePurchaseInvoiceSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, items: _items, amountPaid: _amountPaid, paymentMethod: _paymentMethod, ...headerUpdates } = input as Record<string, unknown> & { id: number; items?: unknown; amountPaid?: unknown; paymentMethod?: unknown }
      const [existing] = await ctx.db.select().from(purchaseInvoices)
        .where(and(eq(purchaseInvoices.id, id), isNull(purchaseInvoices.deletedAt))).limit(1)
      if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Purchase invoice not found' })

      const updates: Record<string, unknown> = { updatedAt: new Date().toISOString() }
      if (headerUpdates.supplierRef !== undefined) updates.supplierRef = headerUpdates.supplierRef
      if (headerUpdates.invoiceDate !== undefined) updates.invoiceDate = headerUpdates.invoiceDate
      if (headerUpdates.dueDate !== undefined) updates.dueDate = headerUpdates.dueDate
      if (headerUpdates.notes !== undefined) updates.notes = headerUpdates.notes

      await ctx.db.update(purchaseInvoices).set(updates).where(eq(purchaseInvoices.id, id))
      return { success: true, id }
    }),
})
