import { z } from 'zod'
import { eq, and, isNull, like, desc, sql, inArray, gte, lte } from 'drizzle-orm'
import { TRPCError } from '@trpc/server'
import { randomUUID } from 'crypto'
import { router, protectedProcedure } from '../init'
import {
  purchaseInvoices, purchaseInvoiceItems,
  products, productStocks, payments, inventoryTransactions, auditLogs, suppliers, accountingEntries,
} from '../../schema/tables'
import {
  createPurchaseInvoiceSchema, updatePurchaseInvoiceSchema, paginationSchema,
} from '../../schema/validators'
import { applyDiscount, calcLineTotals } from '../../utils/money'
import { purchaseJournal, replaceJournalEntries } from './accounting'

export const purchaseInvoicesRouter = router({
  list: protectedProcedure
    .input(paginationSchema.extend({
      supplierId: z.number().int().positive().optional(),
      // Optional date range (ISO yyyy-mm-dd) — used by reports so totals
      // are filtered server-side instead of on a truncated page of rows
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      to:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const { page, perPage, sortDir, supplierId, from, to } = input
      const offset = (page - 1) * perPage
      const conditions = [isNull(purchaseInvoices.deletedAt)]
      if (supplierId) conditions.push(eq(purchaseInvoices.supplierId, supplierId))
      if (from) conditions.push(gte(purchaseInvoices.invoiceDate, from))
      if (to)   conditions.push(lte(purchaseInvoices.invoiceDate, to))
      // branch isolation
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
      const branchGuard = ctx.user.branchId !== null
        ? eq(purchaseInvoices.branchId, ctx.user.branchId)
        : undefined
      const [invoice] = await ctx.db.select().from(purchaseInvoices)
        .where(and(eq(purchaseInvoices.id, input.id), isNull(purchaseInvoices.deletedAt), branchGuard)).limit(1)
      if (!invoice) return null
      const items = await ctx.db.select().from(purchaseInvoiceItems)
        .where(eq(purchaseInvoiceItems.invoiceId, input.id))
        .orderBy(purchaseInvoiceItems.sortOrder)
      return { ...invoice, items }
    }),

  create: protectedProcedure
    .input(createPurchaseInvoiceSchema)
    .mutation(async ({ ctx, input }) => {
      const { items, amountPaid, paymentMethod, branchId: requestedBranchId, ...header } = input
      const lineItems = items.map((item, i) => calcLineTotals(item, 'purchase', i))
      // subtotal = sum of net pre-tax amounts (after per-line discounts, before invoice-level discount)
      const subtotal = lineItems.reduce((s, l) => s + l.lineTotal - l.taxAmount, 0)
      const { discountAmount } = applyDiscount(subtotal, header.discountType, header.discountValue)
      const taxAmount = lineItems.reduce((s, l) => s + l.taxAmount, 0)
      const total = subtotal - discountAmount + taxAmount + (header.shippingCost ?? 0)
      if (amountPaid > total) {
        throw new TRPCError({
          code:    'BAD_REQUEST',
          message: `Payment exceeds invoice total. Outstanding: ${total}`,
        })
      }

      const status = amountPaid >= total ? 'paid' : amountPaid > 0 ? 'partial' : 'confirmed'
      const branchId = ctx.user.branchId ?? requestedBranchId ?? null
      if (ctx.user.branchId !== null && requestedBranchId !== undefined && requestedBranchId !== ctx.user.branchId) {
        throw new TRPCError({ code: 'FORBIDDEN', message: 'Cannot create invoices for another branch' })
      }

      return ctx.db.transaction(async (tx) => {
        const [invoice] = await tx.insert(purchaseInvoices).values({
          ...header,
          branchId,
          invoiceNo:     `TEMP-${randomUUID()}`,
          subtotal, discountAmount, taxAmount, total, amountPaid,
          status,
          createdBy: ctx.user.id,
        }).returning()

        const invoiceNo = `PO-${String(invoice!.id).padStart(5, '0')}`
        await tx.update(purchaseInvoices).set({ invoiceNo }).where(eq(purchaseInvoices.id, invoice!.id))

        // HSN codes: prefer the product master's HSN, fall back to the value sent with the line
        const productIds = lineItems.map((l) => l.productId).filter((id): id is number => !!id)
        const hsnCodeMap = new Map<number, string>()
        if (productIds.length > 0) {
          const prods = await tx.select({ id: products.id, hsnCode: products.hsnCode })
            .from(products).where(inArray(products.id, productIds))
          for (const p of prods) hsnCodeMap.set(p.id, p.hsnCode ?? '')
        }

        await tx.insert(purchaseInvoiceItems).values(
          lineItems.map((l, idx) => ({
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
            hsnCode:        l.productId ? (hsnCodeMap.get(l.productId) ?? items[idx]?.hsnCode ?? '') : (items[idx]?.hsnCode ?? ''),
          })),
        )

        // atomic stock addition — no read-then-write race condition
        for (const l of lineItems) {
          if (l.productId) {
            const [updated] = await tx.update(products)
              .set({
                quantity:  sql`${products.quantity} + ${l.quantity}`,
                costPrice: l.costPrice ?? 0,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(products.id, l.productId))
              .returning({ quantity: products.quantity, branchId: products.branchId })
            if (updated?.branchId !== null && updated?.branchId !== undefined) {
              await tx.insert(productStocks).values({
                productId: l.productId,
                branchId: updated.branchId,
                quantity: updated.quantity,
              }).onConflictDoUpdate({
                target: [productStocks.productId, productStocks.branchId],
                set: { quantity: updated.quantity, updatedAt: new Date().toISOString() },
              })
            }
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

        if (header.supplierId) {
          await tx.update(suppliers)
            .set({ balance: sql`${suppliers.balance} + ${total - amountPaid}`, updatedAt: new Date().toISOString() })
            .where(eq(suppliers.id, header.supplierId))
        }

        // emit audit log entry
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '', action: 'create', entity: 'purchase_invoice',
          entityId: invoice!.id,
          newData: JSON.stringify({ invoiceNo, total, status }),
        })

        await replaceJournalEntries(tx, purchaseJournal({
          invoiceId:    invoice!.id,
          invoiceNo,
          invoiceDate:  header.invoiceDate,
          total,
          taxAmount,
          shippingCost: header.shippingCost ?? 0,
          amountPaid,
          branchId:     invoice!.branchId,
          createdBy:    ctx.user.id,
        }))

        return { ...invoice!, invoiceNo }
      })
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        const branchGuard = ctx.user.branchId !== null
          ? eq(purchaseInvoices.branchId, ctx.user.branchId)
          : undefined
        const [existing] = await tx.select().from(purchaseInvoices)
          .where(and(eq(purchaseInvoices.id, input.id), isNull(purchaseInvoices.deletedAt), branchGuard))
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

        if (existing.supplierId) {
          await tx.update(suppliers)
            .set({ balance: sql`${suppliers.balance} - ${existing.total - existing.amountPaid}`, updatedAt: new Date().toISOString() })
            .where(eq(suppliers.id, existing.supplierId))
        }

        // emit audit log entry
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '', action: 'delete', entity: 'purchase_invoice',
          entityId: input.id,
          oldData: JSON.stringify({ invoiceNo: existing.invoiceNo, total: existing.total }),
        })
        await tx.delete(accountingEntries).where(eq(accountingEntries.entryGroupId, `purchase_invoice:${input.id}`))

        return { success: true }
      })
    }),

  update: protectedProcedure
    .input(updatePurchaseInvoiceSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, items: _items, amountPaid: _amountPaid, paymentMethod: _paymentMethod, ...headerUpdates } = input as Record<string, unknown> & { id: number; items?: unknown; amountPaid?: unknown; paymentMethod?: unknown }
      const [existing] = await ctx.db.select().from(purchaseInvoices)
        .where(and(
          eq(purchaseInvoices.id, id),
          isNull(purchaseInvoices.deletedAt),
          ctx.user.branchId !== null ? eq(purchaseInvoices.branchId, ctx.user.branchId) : undefined,
        )).limit(1)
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
