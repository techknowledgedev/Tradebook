import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, and, isNull, desc, sql, inArray, gte, lte } from 'drizzle-orm'
import { randomUUID } from 'crypto'
import { router, protectedProcedure } from '../init'
import {
  saleInvoices, saleInvoiceItems,
  products, productStocks, payments, inventoryTransactions, auditLogs, customers, accountingEntries,
  branches, settings,
} from '../../schema/tables'
import { createSaleInvoiceSchema, updateSaleInvoiceSchema, paginationSchema } from '../../schema/validators'
import { applyDiscount, calcLineTotals } from '../../utils/money'
import { replaceJournalEntries, saleJournal } from './accounting'

export const saleInvoicesRouter = router({
  list: protectedProcedure
    .input(paginationSchema.extend({
      customerId: z.number().int().positive().optional(),
      // Optional date range (ISO yyyy-mm-dd) — used by reports so totals
      // are filtered server-side instead of on a truncated page of rows
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      to:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const { page, perPage, sortDir, customerId, from, to } = input
      const offset = (page - 1) * perPage
      const conditions = [isNull(saleInvoices.deletedAt)]
      if (customerId) conditions.push(eq(saleInvoices.customerId, customerId))
      if (from) conditions.push(gte(saleInvoices.invoiceDate, from))
      if (to)   conditions.push(lte(saleInvoices.invoiceDate, to))
      // branch isolation — restrict to user's assigned branch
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
      const branchGuard = ctx.user.branchId !== null
        ? eq(saleInvoices.branchId, ctx.user.branchId)
        : undefined
      const [invoice] = await ctx.db.select().from(saleInvoices)
        .where(and(eq(saleInvoices.id, input.id), isNull(saleInvoices.deletedAt), branchGuard)).limit(1)
      if (!invoice) return null
      const items = await ctx.db.select().from(saleInvoiceItems)
        .where(eq(saleInvoiceItems.invoiceId, input.id))
        .orderBy(saleInvoiceItems.sortOrder)
      return { ...invoice, items }
    }),

  /** Record e-invoice (IRP) references — IRN, ack no, e-way bill — after portal registration */
  setEInvoice: protectedProcedure
    .input(z.object({
      id:         z.number().int().positive(),
      irn:        z.string().trim().max(100).default(''),
      ackNo:      z.string().trim().max(50).default(''),
      ewayBillNo: z.string().trim().max(50).default(''),
    }))
    .mutation(async ({ ctx, input }) => {
      const branchGuard = ctx.user.branchId !== null
        ? eq(saleInvoices.branchId, ctx.user.branchId)
        : undefined
      const [updated] = await ctx.db.update(saleInvoices)
        .set({ irn: input.irn, ackNo: input.ackNo, ewayBillNo: input.ewayBillNo, updatedAt: new Date().toISOString() })
        .where(and(eq(saleInvoices.id, input.id), isNull(saleInvoices.deletedAt), branchGuard))
        .returning({ id: saleInvoices.id })
      if (!updated) throw new TRPCError({ code: 'NOT_FOUND', message: 'Invoice not found' })
      await ctx.db.insert(auditLogs).values({
        userId:    ctx.user.id,
        ipAddress: ctx.requestIp ?? '',
        userAgent: ctx.userAgent ?? '',
        action:   'update',
        entity:   'sale_invoice',
        entityId: input.id,
        newData:  JSON.stringify({ irn: input.irn, ackNo: input.ackNo, ewayBillNo: input.ewayBillNo }),
      })
      return { ok: true }
    }),

  create: protectedProcedure
    .input(createSaleInvoiceSchema)
    .mutation(async ({ ctx, input }) => {
      const { items, amountPaid: amountPaidInput, paymentMethod, cashReceived, branchId: requestedBranchId, ...header } = input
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
        const [invoice] = await tx.insert(saleInvoices).values({
          ...header,
          branchId,
          invoiceNo:     `TEMP-${randomUUID()}`,
          subtotal, discountAmount, taxAmount, total, amountPaid, cashReceived,
          changeGiven: Math.max(0, cashReceived - total),
          paymentMethod: paymentMethod ?? 'cash',
          status,
          createdBy: ctx.user.id,
        }).returning()

        // ── Invoice numbering ─────────────────────────────────────────────
        // Branch with a code → per-branch gapless sequence: CODE-PREFIX-00042.
        // Otherwise → global numbering from the row id: PREFIX-00042.
        const [st] = await tx.select({ invoicePrefix: settings.invoicePrefix }).from(settings).limit(1)
        const prefix = st?.invoicePrefix?.trim() || 'INV'
        let invoiceNo = `${prefix}-${String(invoice!.id).padStart(5, '0')}`
        if (branchId !== null) {
          const [br] = await tx.update(branches)
            .set({ invoiceSeq: sql`${branches.invoiceSeq} + 1` })
            .where(eq(branches.id, branchId))
            .returning({ code: branches.code, seq: branches.invoiceSeq })
          if (br?.code) {
            invoiceNo = `${br.code}-${prefix}-${String(br.seq).padStart(5, '0')}`
          }
        }
        await tx.update(saleInvoices).set({ invoiceNo }).where(eq(saleInvoices.id, invoice!.id))

        await tx.insert(saleInvoiceItems).values(
          lineItems.map((l, idx) => ({
            invoiceId:       invoice!.id,
            productId:       l.productId,
            productName:     l.productName,
            sku:             l.sku,
            unit:            l.unit,
            quantity:        l.quantity,
            sellingPrice:    l.sellingPrice ?? 0,
            costPrice:       l.productId ? (costPriceMap.get(l.productId) ?? 0) : 0,
            discountPercent: l.discountPercent ?? 0,
            discountAmount:  l.discountAmount,
            taxRate:         l.taxRate,
            taxAmount:       l.taxAmount,
            lineTotal:       l.lineTotal,
            sortOrder:       l.sortOrder,
            hsnCode:         l.productId ? (hsnCodeMap.get(l.productId) ?? items[idx]?.hsnCode ?? '') : (items[idx]?.hsnCode ?? ''),
            serialNumbers:   items[idx]?.serialNumbers ?? '',
          })),
        )

        // atomic stock deduction — no read-then-write race condition
        for (const l of lineItems) {
          if (l.productId) {
            const [updated] = await tx.update(products)
              .set({
                quantity:  sql`${products.quantity} - ${l.quantity}`,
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

        if (header.customerId) {
          await tx.update(customers)
            .set({ balance: sql`${customers.balance} + ${total - amountPaid}`, updatedAt: new Date().toISOString() })
            .where(eq(customers.id, header.customerId))
        }

        // emit audit log entry for the create
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '', action: 'create', entity: 'sale_invoice',
          entityId: invoice!.id,
          newData: JSON.stringify({ invoiceNo, total, status }),
        })

        await replaceJournalEntries(tx, saleJournal({
          invoiceId:     invoice!.id,
          invoiceNo,
          invoiceDate:   header.invoiceDate,
          total,
          taxAmount,
          amountPaid,
          paymentMethod,
          branchId:      invoice!.branchId,
          createdBy:     ctx.user.id,
        }))

        return { ...invoice!, invoiceNo }
      })
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.transaction(async (tx) => {
        const branchGuard = ctx.user.branchId !== null
          ? eq(saleInvoices.branchId, ctx.user.branchId)
          : undefined
        const [existing] = await tx.select().from(saleInvoices)
          .where(and(eq(saleInvoices.id, input.id), isNull(saleInvoices.deletedAt), branchGuard))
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

        if (existing.customerId) {
          await tx.update(customers)
            .set({ balance: sql`${customers.balance} - ${existing.total - existing.amountPaid}`, updatedAt: new Date().toISOString() })
            .where(eq(customers.id, existing.customerId))
        }

        // emit audit log entry for the delete
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '', action: 'delete', entity: 'sale_invoice',
          entityId: input.id,
          oldData: JSON.stringify({ invoiceNo: existing.invoiceNo, total: existing.total, status: existing.status }),
        })
        await tx.delete(accountingEntries).where(eq(accountingEntries.entryGroupId, `sale_invoice:${input.id}`))

        return { success: true }
      })
    }),

  update: protectedProcedure
    .input(updateSaleInvoiceSchema)
    .mutation(async ({ ctx, input }) => {
      const {
        id,
        items,
        amountPaid: amountPaidInput,
        paymentMethod: _paymentMethod,
        cashReceived: _cashReceived,
        branchId: requestedBranchId,
        ...header
      } = input

      if (amountPaidInput !== undefined || _paymentMethod !== undefined || _cashReceived !== undefined) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Adjust payments through the payments router before editing paid totals' })
      }

      return ctx.db.transaction(async (tx) => {
        const branchGuard = ctx.user.branchId !== null
          ? eq(saleInvoices.branchId, ctx.user.branchId)
          : undefined
        const [existing] = await tx.select().from(saleInvoices)
          .where(and(eq(saleInvoices.id, id), isNull(saleInvoices.deletedAt), branchGuard))
          .limit(1)
        if (!existing) throw new TRPCError({ code: 'NOT_FOUND', message: 'Sale invoice not found' })
        if (requestedBranchId !== undefined && requestedBranchId !== existing.branchId) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot move an existing invoice to another branch' })
        }

        const oldItems = await tx.select().from(saleInvoiceItems)
          .where(eq(saleInvoiceItems.invoiceId, id))
          .orderBy(saleInvoiceItems.sortOrder)
        const sourceItems = items ?? oldItems.map((item) => ({
          productId:      item.productId ?? undefined,
          productName:    item.productName,
          sku:            item.sku,
          unit:           item.unit,
          quantity:       item.quantity,
          sellingPrice:   item.sellingPrice,
          discountAmount: item.discountAmount,
          taxRate:        item.taxRate,
          sortOrder:      item.sortOrder,
          hsnCode:        item.hsnCode ?? '',
        }))
        const lineItems = sourceItems.map((item, i) => calcLineTotals(item, 'sale', i))

        const productIds = sourceItems.map(i => i.productId).filter((productId): productId is number => productId != null)
        const costPriceMap = new Map<number, number>()
        const hsnCodeMap   = new Map<number, string>()
        if (productIds.length > 0) {
          const prods = await tx.select({ id: products.id, costPrice: products.costPrice, hsnCode: products.hsnCode })
            .from(products).where(inArray(products.id, productIds))
          for (const p of prods) {
            costPriceMap.set(p.id, p.costPrice)
            hsnCodeMap.set(p.id, (p as Record<string, unknown>).hsnCode as string ?? '')
          }
        }

        const discountType = header.discountType ?? existing.discountType
        const discountValue = header.discountValue ?? existing.discountValue
        const subtotal = lineItems.reduce((s, l) => s + l.lineTotal - l.taxAmount, 0)
        const { discountAmount } = applyDiscount(subtotal, discountType as 'fixed' | 'percent', discountValue)
        const taxAmount = lineItems.reduce((s, l) => s + l.taxAmount, 0)
        const total = subtotal - discountAmount + taxAmount
        if (existing.amountPaid > total) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: `Edited total cannot be below amount already paid. Paid: ${existing.amountPaid}` })
        }
        const status = existing.amountPaid >= total ? 'paid' : existing.amountPaid > 0 ? 'partial' : 'confirmed'

        if (items !== undefined) {
          for (const item of oldItems) {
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
                productId: item.productId, type: 'sale_edit_reverse', referenceType: 'sale_invoice',
                referenceId: id, quantity: item.quantity,
                balanceAfter: updated?.quantity ?? 0,
                unitCost: item.sellingPrice, createdBy: ctx.user.id,
              })
            }
          }

          await tx.delete(saleInvoiceItems).where(eq(saleInvoiceItems.invoiceId, id))
          await tx.insert(saleInvoiceItems).values(
            lineItems.map((l, idx) => ({
              invoiceId:      id,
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
              hsnCode:        l.productId ? (hsnCodeMap.get(l.productId) ?? sourceItems[idx]?.hsnCode ?? '') : (sourceItems[idx]?.hsnCode ?? ''),
            })),
          )

          for (const l of lineItems) {
            if (l.productId) {
              const [updated] = await tx.update(products)
                .set({
                  quantity:  sql`${products.quantity} - ${l.quantity}`,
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
                productId: l.productId, type: 'sale_edit_apply', referenceType: 'sale_invoice',
                referenceId: id, quantity: -l.quantity,
                balanceAfter: updated?.quantity ?? 0,
                unitCost: l.sellingPrice ?? 0, createdBy: ctx.user.id,
              })
            }
          }
        }

        const oldOutstanding = existing.total - existing.amountPaid
        const newOutstanding = total - existing.amountPaid
        const nextCustomerId = header.customerId !== undefined ? header.customerId : existing.customerId
        if (existing.customerId && existing.customerId !== nextCustomerId) {
          await tx.update(customers)
            .set({ balance: sql`${customers.balance} - ${oldOutstanding}`, updatedAt: new Date().toISOString() })
            .where(eq(customers.id, existing.customerId))
        }
        if (nextCustomerId) {
          const delta = existing.customerId === nextCustomerId ? newOutstanding - oldOutstanding : newOutstanding
          await tx.update(customers)
            .set({ balance: sql`${customers.balance} + ${delta}`, updatedAt: new Date().toISOString() })
            .where(eq(customers.id, nextCustomerId))
        }

        await tx.update(saleInvoices).set({
          ...header,
          branchId: existing.branchId,
          subtotal,
          discountType,
          discountValue,
          discountAmount,
          taxAmount,
          total,
          status,
          changeGiven: 0,
          updatedAt: new Date().toISOString(),
        }).where(eq(saleInvoices.id, id))

        await tx.insert(auditLogs).values({
          userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '', action: 'update', entity: 'sale_invoice',
          entityId: id,
          oldData: JSON.stringify({ invoiceNo: existing.invoiceNo, total: existing.total, status: existing.status }),
          newData: JSON.stringify({ invoiceNo: existing.invoiceNo, total, status }),
        })

        await replaceJournalEntries(tx, saleJournal({
          invoiceId:     id,
          invoiceNo:     existing.invoiceNo,
          invoiceDate:   header.invoiceDate ?? existing.invoiceDate,
          total,
          taxAmount,
          amountPaid:    existing.amountPaid,
          paymentMethod: existing.paymentMethod,
          branchId:      existing.branchId,
          createdBy:     ctx.user.id,
        }))

        const [updated] = await tx.select().from(saleInvoices).where(eq(saleInvoices.id, id)).limit(1)
        return updated
      })
    }),
})
