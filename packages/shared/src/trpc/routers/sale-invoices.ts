import { z } from 'zod'
import { eq, and, isNull, desc, sql, inArray } from 'drizzle-orm'
import { randomUUID } from 'crypto'
import { router, protectedProcedure } from '../init'
import {
  saleInvoices, saleInvoiceItems,
  products, customers, payments, inventoryTransactions,
} from '../../schema/tables'
import { createSaleInvoiceSchema, paginationSchema } from '../../schema/validators'
import { applyDiscount, calcLineTotals } from '../../utils/money'

export const saleInvoicesRouter = router({
  list: protectedProcedure
    .input(paginationSchema.extend({ customerId: z.number().int().positive().optional() }))
    .query(async ({ ctx, input }) => {
      const { page, perPage, sortDir, customerId } = input
      const offset = (page - 1) * perPage
      const conditions = [isNull(saleInvoices.deletedAt)]
      if (customerId) conditions.push(eq(saleInvoices.customerId, customerId))
      const where = and(...conditions)
      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(saleInvoices)
          .where(where)
          .orderBy(sortDir === 'asc' ? saleInvoices.invoiceDate : desc(saleInvoices.invoiceDate))
          .limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(saleInvoices).where(where),
      ])
      return { rows, total: countRows[0]?.count ?? 0, page, perPage }
    }),

  byId: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [invoice] = await ctx.db.select().from(saleInvoices)
        .where(eq(saleInvoices.id, input.id)).limit(1)
      if (!invoice) return null
      const items = await ctx.db.select().from(saleInvoiceItems)
        .where(eq(saleInvoiceItems.invoiceId, input.id))
        .orderBy(saleInvoiceItems.sortOrder)
      return { ...invoice, items }
    }),

  create: protectedProcedure
    .input(createSaleInvoiceSchema)
    .mutation(async ({ ctx, input }) => {
      const { items, amountPaid: amountPaidInput, paymentMethod, cashReceived, ...header } = input
      const lineItems = items.map((item, i) => calcLineTotals(item, 'sale', i))

      // Look up historical costPrice for each product at time of sale
      const productIds = items.map(i => i.productId).filter((id): id is number => id != null)
      const costPriceMap = new Map<number, number>()
      const hsnCodeMap   = new Map<number, string>()
      if (productIds.length > 0) {
        const prods = await ctx.db.select({ id: products.id, costPrice: products.costPrice, hsnCode: products.hsnCode })
          .from(products).where(inArray(products.id, productIds))
        for (const p of prods) {
          costPriceMap.set(p.id, p.costPrice)
          hsnCodeMap.set(p.id, (p as Record<string, unknown>).hsnCode as string ?? '')
        }
      }
      // subtotal = sum of net pre-tax amounts (after per-line discounts, before invoice-level discount)
      const subtotal = lineItems.reduce((s, l) => s + l.lineTotal - l.taxAmount, 0)
      const { discountAmount } = applyDiscount(subtotal, header.discountType, header.discountValue)
      const taxAmount = lineItems.reduce((s, l) => s + l.taxAmount, 0)
      const total = subtotal - discountAmount + taxAmount
      // Use cashReceived as amountPaid when not explicitly set (covers standard POS sales)
      const amountPaid = amountPaidInput || Math.min(cashReceived, total)

      const [invoice] = await ctx.db.insert(saleInvoices).values({
        ...header,
        // Use a temporary unique placeholder; replaced below using the autoincrement id
        invoiceNo:     `TEMP-${randomUUID()}`,
        subtotal, discountAmount, taxAmount, total, amountPaid, cashReceived,
        changeGiven: Math.max(0, cashReceived - total),
        paymentMethod: paymentMethod ?? 'cash',
        status: amountPaid >= total ? 'paid' : amountPaid > 0 ? 'partial' : 'confirmed',
        createdBy: ctx.user.id,
      }).returning()

      // Derive invoice number from the autoincrement PK — race-condition safe
      const invoiceNo = `INV-${String(invoice!.id).padStart(5, '0')}`
      await ctx.db.update(saleInvoices).set({ invoiceNo }).where(eq(saleInvoices.id, invoice!.id))

      await ctx.db.insert(saleInvoiceItems).values(
        lineItems.map((l, idx) => ({
          invoiceId:      invoice!.id,
          productId:      l.productId,
          productName:    l.productName,
          sku:            l.sku,
          unit:           l.unit,
          quantity:       l.quantity,
          sellingPrice:   l.sellingPrice ?? 0,
          costPrice:      l.productId ? (costPriceMap.get(l.productId) ?? 0) : 0,
          discountAmount: l.discountAmount,
          taxRate:        l.taxRate,
          taxAmount:      l.taxAmount,
          lineTotal:      l.lineTotal,
          sortOrder:      l.sortOrder,
          hsnCode:        l.productId ? (hsnCodeMap.get(l.productId) ?? items[idx]?.hsnCode ?? '') : (items[idx]?.hsnCode ?? ''),
        })),
      )

      // Reduce inventory
      for (const l of lineItems) {
        if (l.productId) {
          const [p] = await ctx.db.select({ quantity: products.quantity }).from(products).where(eq(products.id, l.productId)).limit(1)
          const newQty = (p?.quantity ?? 0) - l.quantity
          await ctx.db.update(products).set({ quantity: newQty, updatedAt: new Date().toISOString() }).where(eq(products.id, l.productId))
          await ctx.db.insert(inventoryTransactions).values({
            productId: l.productId, type: 'sale', referenceType: 'sale_invoice',
            referenceId: invoice!.id, quantity: -l.quantity, balanceAfter: newQty,
            unitCost: l.sellingPrice ?? 0, createdBy: ctx.user.id,
          })
        }
      }

      if (amountPaid > 0) {
        await ctx.db.insert(payments).values({
          referenceType: 'sale', referenceId: invoice!.id,
          amount: amountPaid, method: paymentMethod ?? 'cash',
          paidAt: header.invoiceDate, createdBy: ctx.user.id,
        })
      }

      return { ...invoice!, invoiceNo }
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(saleInvoices)
        .set({ deletedAt: new Date().toISOString(), status: 'cancelled' })
        .where(eq(saleInvoices.id, input.id))
      return { success: true }
    }),
})
