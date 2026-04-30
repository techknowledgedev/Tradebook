import { z } from 'zod'
import { eq, and, isNull, desc, sql } from 'drizzle-orm'
import { router, protectedProcedure } from '../init'
import {
  quotations, quotationItems,
  customers, saleInvoices, saleInvoiceItems,
  products, inventoryTransactions,
} from '../../schema/tables'
import { createQuotationSchema, updateQuotationSchema, paginationSchema } from '../../schema/validators'
import { applyDiscount } from '../../utils/money'

function calcQuotationLineTotals(item: {
  quantity: number
  sellingPrice: number
  discountAmount: number
  taxRate: number
  sortOrder: number
  productId?: number
  productName: string
  sku: string
  unit: string
}) {
  const net      = item.quantity * item.sellingPrice - item.discountAmount
  const taxAmount = Math.round(net * item.taxRate / 10_000)
  return { ...item, taxAmount, lineTotal: net + taxAmount }
}

export const quotationsRouter = router({
  list: protectedProcedure
    .input(paginationSchema.extend({
      customerId: z.number().int().positive().optional(),
      status:     z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const { page, perPage, search, sortDir, customerId, status } = input
      const offset = (page - 1) * perPage
      const conditions = [isNull(quotations.deletedAt)]
      if (customerId) conditions.push(eq(quotations.customerId, customerId))
      if (status) conditions.push(eq(quotations.status, status))
      // HIGH-1: restrict non-admin users to their own branch
      if (ctx.user.branchId !== null) conditions.push(eq(quotations.branchId, ctx.user.branchId))
      const where = and(...conditions)
      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(quotations)
          .where(where)
          .orderBy(sortDir === 'asc' ? quotations.quotationDate : desc(quotations.quotationDate))
          .limit(perPage).offset(offset),
        ctx.db.select({ count: sql<number>`count(*)` }).from(quotations).where(where),
      ])
      // Attach customer names
      const customerIds = [...new Set(rows.filter((r) => r.customerId).map((r) => r.customerId!))]
      let customerMap = new Map<number, string>()
      if (customerIds.length > 0) {
        const custs = await ctx.db.select({ id: customers.id, name: customers.name })
          .from(customers).where(
            customerIds.length === 1
              ? eq(customers.id, customerIds[0]!)
              : sql`${customers.id} IN (${sql.join(customerIds.map((id) => sql`${id}`), sql`, `)})`
          )
        customerMap = new Map(custs.map((c) => [c.id, c.name]))
      }
      return {
        rows: rows.map((r) => ({ ...r, customerName: r.customerId ? (customerMap.get(r.customerId) ?? '') : '' })),
        total: countRows[0]?.count ?? 0,
        page,
        perPage,
      }
    }),

  byId: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [quotation] = await ctx.db.select().from(quotations)
        .where(and(eq(quotations.id, input.id), isNull(quotations.deletedAt))).limit(1)
      if (!quotation) return null
      const items = await ctx.db.select().from(quotationItems)
        .where(eq(quotationItems.quotationId, input.id))
        .orderBy(quotationItems.sortOrder)
      let customerName = ''
      if (quotation.customerId) {
        const [c] = await ctx.db.select({ name: customers.name }).from(customers)
          .where(eq(customers.id, quotation.customerId)).limit(1)
        customerName = c?.name ?? ''
      }
      return { ...quotation, items, customerName }
    }),

  create: protectedProcedure
    .input(createQuotationSchema)
    .mutation(async ({ ctx, input }) => {
      const { items, ...header } = input
      const lineItems = items.map((item, i) => calcQuotationLineTotals({ ...item, sortOrder: item.sortOrder ?? i }))
      const subtotal = lineItems.reduce((s, l) => s + l.lineTotal - l.taxAmount, 0)
      const { discountAmount } = applyDiscount(subtotal, header.discountType, header.discountValue)
      const taxAmount = lineItems.reduce((s, l) => s + l.taxAmount, 0)
      const total = subtotal - discountAmount + taxAmount

      const [quotation] = await ctx.db.insert(quotations).values({
        ...header,
        quotationNo: `TEMP-${Date.now()}`,
        subtotal, discountAmount, taxAmount, total,
        status: 'draft',
        createdBy: ctx.user.id,
      }).returning()

      const quotationNo = `QT-${String(quotation!.id).padStart(5, '0')}`
      await ctx.db.update(quotations)
        .set({ quotationNo })
        .where(eq(quotations.id, quotation!.id))

      await ctx.db.insert(quotationItems).values(
        lineItems.map((l) => ({
          quotationId:    quotation!.id,
          productId:      l.productId,
          productName:    l.productName,
          sku:            l.sku,
          unit:           l.unit,
          quantity:       l.quantity,
          sellingPrice:   l.sellingPrice,
          discountAmount: l.discountAmount,
          taxRate:        l.taxRate,
          taxAmount:      l.taxAmount,
          lineTotal:      l.lineTotal,
          sortOrder:      l.sortOrder,
        })),
      )

      return { ...quotation!, quotationNo }
    }),

  update: protectedProcedure
    .input(updateQuotationSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, items, ...header } = input
      if (items) {
        const lineItems = items.map((item, i) => calcQuotationLineTotals({ ...item, sortOrder: item.sortOrder ?? i }))
        const subtotal = lineItems.reduce((s, l) => s + l.lineTotal - l.taxAmount, 0)
        const { discountAmount } = applyDiscount(subtotal, header.discountType ?? 'fixed', header.discountValue ?? 0)
        const taxAmount = lineItems.reduce((s, l) => s + l.taxAmount, 0)
        const total = subtotal - discountAmount + taxAmount
        await ctx.db.delete(quotationItems).where(eq(quotationItems.quotationId, id!))
        await ctx.db.insert(quotationItems).values(
          lineItems.map((l) => ({
            quotationId: id!, productId: l.productId, productName: l.productName,
            sku: l.sku, unit: l.unit, quantity: l.quantity, sellingPrice: l.sellingPrice,
            discountAmount: l.discountAmount, taxRate: l.taxRate, taxAmount: l.taxAmount,
            lineTotal: l.lineTotal, sortOrder: l.sortOrder,
          })),
        )
        await ctx.db.update(quotations)
          .set({ ...header, subtotal, discountAmount, taxAmount, total, updatedAt: new Date().toISOString(), version: sql`version + 1` })
          .where(eq(quotations.id, id!))
      } else {
        await ctx.db.update(quotations)
          .set({ ...header, updatedAt: new Date().toISOString(), version: sql`version + 1` })
          .where(eq(quotations.id, id!))
      }
      return { success: true }
    }),

  updateStatus: protectedProcedure
    .input(z.object({
      id:     z.number().int().positive(),
      status: z.enum(['draft', 'sent', 'accepted', 'rejected', 'converted']),
    }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(quotations)
        .set({ status: input.status, updatedAt: new Date().toISOString() })
        .where(eq(quotations.id, input.id))
      return { success: true }
    }),

  convertToInvoice: protectedProcedure
    .input(z.object({
      id:            z.number().int().positive(),
      invoiceDate:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      paymentMethod: z.string().default('cash'),
    }))
    .mutation(async ({ ctx, input }) => {
      const [quotation] = await ctx.db.select().from(quotations)
        .where(and(eq(quotations.id, input.id), isNull(quotations.deletedAt))).limit(1)
      if (!quotation) throw new Error('Quotation not found')
      if (quotation.status === 'converted') throw new Error('Already converted to invoice')

      const items = await ctx.db.select().from(quotationItems)
        .where(eq(quotationItems.quotationId, input.id))

      // CRIT-1: wrap all writes in a transaction; CRIT-2: atomic stock deduction
      return ctx.db.transaction(async (tx) => {
        // Create sale invoice
        const [invoice] = await tx.insert(saleInvoices).values({
          invoiceNo:      `TEMP-${Date.now()}`,
          customerId:     quotation.customerId,
          invoiceDate:    input.invoiceDate,
          invoiceType:    'retail',
          status:         'confirmed',
          subtotal:       quotation.subtotal,
          discountType:   quotation.discountType,
          discountValue:  quotation.discountValue,
          discountAmount: quotation.discountAmount,
          taxAmount:      quotation.taxAmount,
          total:          quotation.total,
          amountPaid:     0,
          paymentMethod:  input.paymentMethod,
          cashReceived:   0,
          notes:          quotation.notes ?? '',
          createdBy:      ctx.user.id,
        }).returning()

        const invoiceNo = `INV-${String(invoice!.id).padStart(5, '0')}`
        await tx.update(saleInvoices)
          .set({ invoiceNo })
          .where(eq(saleInvoices.id, invoice!.id))

        await tx.insert(saleInvoiceItems).values(
          items.map((item) => ({
            invoiceId:      invoice!.id,
            productId:      item.productId,
            productName:    item.productName,
            sku:            item.sku,
            unit:           item.unit,
            quantity:       item.quantity,
            sellingPrice:   item.sellingPrice,
            costPrice:      0,
            discountAmount: item.discountAmount,
            taxRate:        item.taxRate,
            taxAmount:      item.taxAmount,
            lineTotal:      item.lineTotal,
            sortOrder:      item.sortOrder,
          })),
        )

        // CRIT-2: atomic stock deduction — no read-then-write race condition
        for (const item of items) {
          if (item.productId) {
            const [updated] = await tx.update(products)
              .set({
                quantity:  sql`${products.quantity} - ${item.quantity}`,
                updatedAt: new Date().toISOString(),
              })
              .where(eq(products.id, item.productId))
              .returning({ quantity: products.quantity })
            await tx.insert(inventoryTransactions).values({
              productId: item.productId, type: 'sale', referenceType: 'sale_invoice',
              referenceId: invoice!.id, quantity: -item.quantity,
              balanceAfter: updated?.quantity ?? 0,
              unitCost: item.sellingPrice, createdBy: ctx.user.id,
            })
          }
        }

        // Mark quotation as converted
        await tx.update(quotations)
          .set({ status: 'converted', convertedToInvoiceId: invoice!.id, updatedAt: new Date().toISOString() })
          .where(eq(quotations.id, input.id))

        return { invoiceId: invoice!.id, invoiceNo }
      })
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.update(quotations)
        .set({ deletedAt: new Date().toISOString() })
        .where(eq(quotations.id, input.id))
      return { success: true }
    }),
})
