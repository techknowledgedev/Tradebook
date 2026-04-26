import { z } from 'zod'
import { eq, and, isNull, like, desc, sql } from 'drizzle-orm'
import { TRPCError } from '@trpc/server'
import { randomUUID } from 'crypto'
import { router, protectedProcedure } from '../init'
import {
  purchaseInvoices, purchaseInvoiceItems,
  products, suppliers, payments, inventoryTransactions,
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
      const [invoice] = await ctx.db.select().from(purchaseInvoices)
        .where(eq(purchaseInvoices.id, input.id)).limit(1)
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

      const [invoice] = await ctx.db.insert(purchaseInvoices).values({
        ...header,
        // Use a temporary unique placeholder; replaced below using the autoincrement id
        invoiceNo:     `TEMP-${randomUUID()}`,
        subtotal, discountAmount, taxAmount, total, amountPaid,
        status: amountPaid >= total ? 'paid' : amountPaid > 0 ? 'partial' : 'confirmed',
        createdBy: ctx.user.id,
      }).returning()

      // Derive invoice number from the autoincrement PK — race-condition safe
      const invoiceNo = `PO-${String(invoice!.id).padStart(5, '0')}`
      await ctx.db.update(purchaseInvoices).set({ invoiceNo }).where(eq(purchaseInvoices.id, invoice!.id))

      await ctx.db.insert(purchaseInvoiceItems).values(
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

      // Update inventory and supplier balance
      for (const l of lineItems) {
        if (l.productId) {
          const [p] = await ctx.db.select({ quantity: products.quantity }).from(products).where(eq(products.id, l.productId)).limit(1)
          const newQty = (p?.quantity ?? 0) + l.quantity
          await ctx.db.update(products).set({ quantity: newQty, costPrice: l.costPrice ?? 0, updatedAt: new Date().toISOString() }).where(eq(products.id, l.productId))
          await ctx.db.insert(inventoryTransactions).values({
            productId: l.productId, type: 'purchase', referenceType: 'purchase_invoice',
            referenceId: invoice!.id, quantity: l.quantity, balanceAfter: newQty,
            unitCost: l.costPrice ?? 0, createdBy: ctx.user.id,
          })
        }
      }

      if (amountPaid > 0) {
        await ctx.db.insert(payments).values({
          referenceType: 'purchase', referenceId: invoice!.id,
          amount: amountPaid, method: paymentMethod,
          paidAt: new Date().toISOString(), createdBy: ctx.user.id,
        })
      }

      return { ...invoice!, invoiceNo }
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(purchaseInvoices)
        .set({ deletedAt: new Date().toISOString(), status: 'cancelled' })
        .where(eq(purchaseInvoices.id, input.id))
      return { success: true }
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
