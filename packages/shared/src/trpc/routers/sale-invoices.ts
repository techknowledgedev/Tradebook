import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, and, isNull, desc, sql, inArray } from 'drizzle-orm'
import { randomUUID } from 'crypto'
import { router, protectedProcedure } from '../init'
import {
  saleInvoices, saleInvoiceItems,
  products, payments, inventoryTransactions, auditLogs,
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
      // HIGH-1: branch isolation — restrict to user's assigned branch
      if (ctx.user.branchId !== null) conditions.push(eq(saleInvoices.branchId, ctx.user.branchId))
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
      // MED-2: exclude soft-deleted invoices
      const [invoice] = await ctx.db.select().from(saleInvoices)
        .where(and(eq(saleInvoices.id, input.id), isNull(saleInvoices.deletedAt))).limit(1)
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

      const subtotal = lineItems.reduce((s, l) => s + l.lineTotal - l.taxAmount, 0)
      const { discountAmount } = applyDiscount(subtotal, header.discountType, header.discountValue)
      const taxAmount = lineItems.reduce((s, l) => s + l.taxAmount, 0)
      const total = subtotal - discountAmount + taxAmount
      const amountPaid = amountPaidInput || Math.min(cashReceived, total)
      const status = amountPaid >= total ? 'paid' : amountPaid > 0 ? 'partial' : 'confirmed'

      // CRIT-1: wrap entire multi-table write in a transaction
      return ctx.db.transaction(async (tx) => {
        const [invoice] = await tx.insert(saleInvoices).values({
          ...header,
          invoiceNo:     `TEMP-${randomUUID()}`,
          subtotal, discountAmount, taxAmount, total, amountPaid, cashReceived,
          changeGiven: Math.max(0, cashReceived - total),
          paymentMethod: paymentMethod ?? 'cash',
          status,
          createdBy: ctx.user.id,
        }).returning()

        const invoiceNo = `INV-${String(invoice!.id).padStart(5, '0')}`
        await tx.update(saleInvoices).set({ invoiceNo }).where(eq(saleInvoices.id, invoice!.id))

        await tx.insert(saleInvoiceItems).values(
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

        // CRIT-2: atomic stock deduction — no read-then-write race condition
        for (const l of lineItems) {
          if (l.productId) {
            const [updated] = await tx.update(products)
              .set({
                quantity:  sql`${products.quantity} - ${l.quantity}`,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(products.id, l.productId))
              .returning({ quantity: products.quantity })
            await tx.insert(inventoryTransactions).values({
              productId: l.productId, type: 'sale', referenceType: 'sale_invoice',
              referenceId: invoice!.id, quantity: -l.quantity,
              balanceAfter: updated?.quantity ?? 0,
              unitCost: l.sellingPrice ?? 0, createdBy: ctx.user.id,
            })
          }
        }

        if (amountPaid > 0) {
          await tx.insert(payments).values({
            referenceType: 'sale', referenceId: invoice!.id,
            amount: amountPaid, method: paymentMethod ?? 'cash',
            paidAt: header.invoiceDate, createdBy: ctx.user.id,
          })
        }

        // MED-5: emit audit log entry for the create
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, action: 'create', entity: 'sale_invoice',
          entityId: invoice!.id,
          newData: JSON.stringify({ invoiceNo, total, status }),
        })

        return { ...invoice!, invoiceNo }
      })
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      // CRIT-1 + CRIT-3: transaction + stock restoration before soft-delete
      return ctx.db.transaction(async (tx) => {
        const [existing] = await tx.select().from(saleInvoices)
          .where(and(eq(saleInvoices.id, input.id), isNull(saleInvoices.deletedAt)))
          .limit(1)
        if (!existing) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Invoice not found or already deleted' })
        }

        // Restore inventory for every line item
        const lineItems = await tx.select().from(saleInvoiceItems)
          .where(eq(saleInvoiceItems.invoiceId, input.id))
        for (const item of lineItems) {
          if (item.productId) {
            const [updated] = await tx.update(products)
              .set({
                quantity:  sql`${products.quantity} + ${item.quantity}`,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(products.id, item.productId))
              .returning({ quantity: products.quantity })
            await tx.insert(inventoryTransactions).values({
              productId: item.productId, type: 'sale_void', referenceType: 'sale_invoice',
              referenceId: input.id, quantity: item.quantity,
              balanceAfter: updated?.quantity ?? 0,
              unitCost: item.sellingPrice, createdBy: ctx.user.id,
            })
          }
        }

        await tx.update(saleInvoices)
          .set({ deletedAt: new Date().toISOString(), status: 'cancelled' })
          .where(eq(saleInvoices.id, input.id))

        // MED-5: emit audit log entry for the delete
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, action: 'delete', entity: 'sale_invoice',
          entityId: input.id,
          oldData: JSON.stringify({ invoiceNo: existing.invoiceNo, total: existing.total, status: existing.status }),
        })

        return { success: true }
      })
    }),
})
