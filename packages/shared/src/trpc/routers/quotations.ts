import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, and, isNull, desc, sql } from 'drizzle-orm'
import { router, protectedProcedure, requireFeature } from '../init'
import {
  quotations, quotationItems,
  customers, saleInvoices, saleInvoiceItems,
  products, productStocks, inventoryTransactions,
} from '../../schema/tables'
import { createQuotationSchema, updateQuotationSchema, paginationSchema } from '../../schema/validators'
import { applyDiscount } from '../../utils/money'

function calcQuotationLineTotals(item: {
  quantity: number
  sellingPrice: number
  discountPercent?: number
  discountAmount: number
  taxRate: number
  sortOrder: number
  productId?: number
  productName: string
  sku: string
  unit: string
}) {
  // % discount overrides flat amount when provided
  const discountAmount = item.discountPercent && item.discountPercent > 0
    ? Math.round(item.quantity * item.sellingPrice * item.discountPercent / 100)
    : item.discountAmount
  const net       = item.quantity * item.sellingPrice - discountAmount
  const taxAmount = Math.round(net * item.taxRate / 10_000)
  return { ...item, discountAmount, taxAmount, lineTotal: net + taxAmount }
}

async function reserveQuotationItems(
  tx: any,
  quotation: { branchId: number | null },
  items: Array<{ productId?: number | null; quantity: number }>,
): Promise<void> {
  for (const item of items) {
    if (!item.productId) continue
    const [product] = await tx.select({ branchId: products.branchId }).from(products)
      .where(eq(products.id, item.productId))
      .limit(1)
    const branchId = quotation.branchId ?? product?.branchId ?? null

    if (branchId !== null) {
      const [updatedStock] = await tx.update(productStocks)
        .set({ reservedQty: sql`${productStocks.reservedQty} + ${item.quantity}`, updatedAt: new Date().toISOString() })
        .where(and(
          eq(productStocks.productId, item.productId),
          eq(productStocks.branchId, branchId),
          sql`${productStocks.quantity} - ${productStocks.reservedQty} >= ${item.quantity}`,
        ))
        .returning({ id: productStocks.id })
      if (!updatedStock) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Insufficient available stock to reserve quotation items' })
      }
    }

    const [updatedProduct] = await tx.update(products)
      .set({ reservedQty: sql`${products.reservedQty} + ${item.quantity}`, updatedAt: new Date().toISOString() })
      .where(and(
        eq(products.id, item.productId),
        sql`${products.quantity} - ${products.reservedQty} >= ${item.quantity}`,
      ))
      .returning({ id: products.id })
    if (!updatedProduct) {
      if (branchId !== null) {
        await tx.update(productStocks)
          .set({ reservedQty: sql`max(0, ${productStocks.reservedQty} - ${item.quantity})`, updatedAt: new Date().toISOString() })
          .where(and(eq(productStocks.productId, item.productId), eq(productStocks.branchId, branchId)))
      }
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Insufficient available stock to reserve quotation items' })
    }
  }
}

async function releaseQuotationItems(
  tx: any,
  quotation: { branchId: number | null },
  items: Array<{ productId?: number | null; quantity: number }>,
): Promise<void> {
  for (const item of items) {
    if (!item.productId) continue
    const [product] = await tx.select({ branchId: products.branchId }).from(products)
      .where(eq(products.id, item.productId))
      .limit(1)
    const branchId = quotation.branchId ?? product?.branchId ?? null

    await tx.update(products)
      .set({ reservedQty: sql`max(0, ${products.reservedQty} - ${item.quantity})`, updatedAt: new Date().toISOString() })
      .where(eq(products.id, item.productId))

    if (branchId !== null) {
      await tx.update(productStocks)
        .set({ reservedQty: sql`max(0, ${productStocks.reservedQty} - ${item.quantity})`, updatedAt: new Date().toISOString() })
        .where(and(eq(productStocks.productId, item.productId), eq(productStocks.branchId, branchId)))
    }
  }
}

async function expireAcceptedQuotationReservations(
  db: any,
  branchId: number | null,
  today = new Date().toISOString().slice(0, 10),
): Promise<number> {
  return db.transaction(async (tx: any) => {
    const expired = await tx.select().from(quotations).where(and(
      isNull(quotations.deletedAt),
      eq(quotations.status, 'accepted'),
      sql`${quotations.validUntil} IS NOT NULL`,
      sql`${quotations.validUntil} < ${today}`,
      branchId !== null ? eq(quotations.branchId, branchId) : undefined,
    ))

    for (const quotation of expired) {
      const items = await tx.select().from(quotationItems).where(eq(quotationItems.quotationId, quotation.id))
      await releaseQuotationItems(tx, quotation, items)
      await tx.update(quotations)
        .set({ status: 'rejected', updatedAt: new Date().toISOString(), version: sql`version + 1` })
        .where(eq(quotations.id, quotation.id))
    }

    return expired.length
  })
}

export const quotationsRouter = router({
  list: protectedProcedure
    .use(requireFeature('quotations'))
    .input(paginationSchema.extend({
      customerId: z.number().int().positive().optional(),
      status:     z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      await expireAcceptedQuotationReservations(ctx.db, ctx.user.branchId)
      const { page, perPage, search, sortDir, customerId, status } = input
      const offset = (page - 1) * perPage
      const conditions = [isNull(quotations.deletedAt)]
      if (customerId) conditions.push(eq(quotations.customerId, customerId))
      if (status) conditions.push(eq(quotations.status, status))
      // restrict non-admin users to their own branch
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
    .use(requireFeature('quotations'))
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      await expireAcceptedQuotationReservations(ctx.db, ctx.user.branchId)
      const [quotation] = await ctx.db.select().from(quotations)
        .where(and(
          eq(quotations.id, input.id),
          isNull(quotations.deletedAt),
          ctx.user.branchId !== null ? eq(quotations.branchId, ctx.user.branchId) : undefined,
        )).limit(1)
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
    .use(requireFeature('quotations'))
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
        branchId: ctx.user.branchId,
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
        lineItems.map((l, idx) => ({
          quotationId:     quotation!.id,
          productId:       l.productId,
          productName:     l.productName,
          sku:             l.sku,
          unit:            l.unit,
          quantity:        l.quantity,
          sellingPrice:    l.sellingPrice,
          discountPercent: l.discountPercent ?? 0,
          discountAmount:  l.discountAmount,
          taxRate:         l.taxRate,
          taxAmount:       l.taxAmount,
          lineTotal:       l.lineTotal,
          sortOrder:       l.sortOrder,
          serialNumbers:   items[idx]?.serialNumbers ?? '',
        })),
      )

      return { ...quotation!, quotationNo }
    }),

  update: protectedProcedure
    .use(requireFeature('quotations'))
    .input(updateQuotationSchema)
    .mutation(async ({ ctx, input }) => {
      const { id, items, ...header } = input
      return ctx.db.transaction(async (tx) => {
        const [existing] = await tx.select().from(quotations)
          .where(and(
            eq(quotations.id, id),
            isNull(quotations.deletedAt),
            ctx.user.branchId !== null ? eq(quotations.branchId, ctx.user.branchId) : undefined,
          )).limit(1)
        if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Quotation not found' })

        if (items) {
          const oldItems = await tx.select().from(quotationItems).where(eq(quotationItems.quotationId, id))
          if (existing.status === 'accepted') await releaseQuotationItems(tx, existing, oldItems)
          const lineItems = items.map((item, i) => calcQuotationLineTotals({ ...item, sortOrder: item.sortOrder ?? i }))
          if (existing.status === 'accepted') await reserveQuotationItems(tx, existing, lineItems)
          const subtotal = lineItems.reduce((s, l) => s + l.lineTotal - l.taxAmount, 0)
          const { discountAmount } = applyDiscount(subtotal, header.discountType ?? existing.discountType as 'fixed' | 'percent', header.discountValue ?? existing.discountValue)
          const taxAmount = lineItems.reduce((s, l) => s + l.taxAmount, 0)
          const total = subtotal - discountAmount + taxAmount
          await tx.delete(quotationItems).where(eq(quotationItems.quotationId, id))
          await tx.insert(quotationItems).values(
            lineItems.map((l, idx) => ({
              quotationId: id, productId: l.productId, productName: l.productName,
              sku: l.sku, unit: l.unit, quantity: l.quantity, sellingPrice: l.sellingPrice,
              discountPercent: l.discountPercent ?? 0, discountAmount: l.discountAmount,
              taxRate: l.taxRate, taxAmount: l.taxAmount,
              lineTotal: l.lineTotal, sortOrder: l.sortOrder,
              serialNumbers: (input.items ?? [])[idx]?.serialNumbers ?? '',
            })),
          )
          await tx.update(quotations)
            .set({ ...header, subtotal, discountAmount, taxAmount, total, updatedAt: new Date().toISOString(), version: sql`version + 1` })
            .where(eq(quotations.id, id))
        } else {
          await tx.update(quotations)
            .set({ ...header, updatedAt: new Date().toISOString(), version: sql`version + 1` })
            .where(eq(quotations.id, id))
        }
        return { success: true }
      })
    }),

  updateStatus: protectedProcedure
    .use(requireFeature('quotations'))
    .input(z.object({
      id:     z.number().int().positive(),
      status: z.enum(['draft', 'sent', 'accepted', 'rejected', 'converted']),
    }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        const [quotation] = await tx.select().from(quotations)
          .where(and(
            eq(quotations.id, input.id),
            isNull(quotations.deletedAt),
            ctx.user.branchId !== null ? eq(quotations.branchId, ctx.user.branchId) : undefined,
          )).limit(1)
        if (!quotation) throw new TRPCError({ code: 'NOT_FOUND', message: 'Quotation not found' })
        const items = await tx.select().from(quotationItems).where(eq(quotationItems.quotationId, input.id))

        if (quotation.status !== 'accepted' && input.status === 'accepted') {
          await reserveQuotationItems(tx, quotation, items)
        }

        if (quotation.status === 'accepted' && input.status !== 'accepted') {
          await releaseQuotationItems(tx, quotation, items)
        }

        await tx.update(quotations)
          .set({ status: input.status, updatedAt: new Date().toISOString() })
          .where(eq(quotations.id, input.id))
        return { success: true }
      })
    }),

  convertToInvoice: protectedProcedure
    .use(requireFeature('quotations'))
    .input(z.object({
      id:            z.number().int().positive(),
      invoiceDate:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      paymentMethod: z.string().default('cash'),
    }))
    .mutation(async ({ ctx, input }) => {
      const [quotation] = await ctx.db.select().from(quotations)
        .where(and(
          eq(quotations.id, input.id),
          isNull(quotations.deletedAt),
          ctx.user.branchId !== null ? eq(quotations.branchId, ctx.user.branchId) : undefined,
        )).limit(1)
      if (!quotation) throw new TRPCError({ code: 'NOT_FOUND', message: 'Quotation not found' })
      if (quotation.status === 'converted') throw new TRPCError({ code: 'BAD_REQUEST', message: 'Already converted to invoice' })

      const items = await ctx.db.select().from(quotationItems)
        .where(eq(quotationItems.quotationId, input.id))

      // wrap all writes in a transaction; atomic stock deduction
      return ctx.db.transaction(async (tx) => {
        // Create sale invoice
        const [invoice] = await tx.insert(saleInvoices).values({
          invoiceNo:      `TEMP-${Date.now()}`,
          customerId:     quotation.customerId,
          branchId:       quotation.branchId,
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

        // atomic stock deduction — no read-then-write race condition
        for (const item of items) {
          if (item.productId) {
            if (quotation.status === 'accepted') {
              await releaseQuotationItems(tx, quotation, [item])
            }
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
              productId: item.productId, type: 'sale', referenceType: 'sale_invoice',
              referenceId: invoice!.id, quantity: -item.quantity,
              balanceAfter: updated?.quantity ?? 0,
              unitCost: item.sellingPrice, createdBy: ctx.user.id,
            })
          }
        }

        if (quotation.customerId) {
          await tx.update(customers)
            .set({ balance: sql`${customers.balance} + ${quotation.total}`, updatedAt: new Date().toISOString() })
            .where(eq(customers.id, quotation.customerId))
        }

        // Mark quotation as converted
        await tx.update(quotations)
          .set({ status: 'converted', convertedToInvoiceId: invoice!.id, updatedAt: new Date().toISOString() })
          .where(eq(quotations.id, input.id))

        return { invoiceId: invoice!.id, invoiceNo }
      })
    }),

  delete: protectedProcedure
    .use(requireFeature('quotations'))
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        const [quotation] = await tx.select().from(quotations)
          .where(and(
            eq(quotations.id, input.id),
            isNull(quotations.deletedAt),
            ctx.user.branchId !== null ? eq(quotations.branchId, ctx.user.branchId) : undefined,
          )).limit(1)
        if (!quotation) throw new TRPCError({ code: 'NOT_FOUND', message: 'Quotation not found' })
        if (quotation.status === 'accepted') {
          const items = await tx.select().from(quotationItems).where(eq(quotationItems.quotationId, input.id))
          await releaseQuotationItems(tx, quotation, items)
        }
        await tx.update(quotations)
          .set({ deletedAt: new Date().toISOString() })
          .where(eq(quotations.id, input.id))
        return { success: true }
      })
    }),

  expireReservations: protectedProcedure
    .use(requireFeature('quotations'))
    .input(z.object({ today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).optional())
    .mutation(async ({ ctx, input }) => {
      const expired = await expireAcceptedQuotationReservations(ctx.db, ctx.user.branchId, input?.today)
      return { expired }
    }),
})
