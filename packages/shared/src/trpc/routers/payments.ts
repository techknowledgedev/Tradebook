import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, and, isNull, sql } from 'drizzle-orm'
import { router, protectedProcedure } from '../init'
import { payments, saleInvoices, purchaseInvoices, auditLogs, customers, suppliers } from '../../schema/tables'
import { createPaymentSchema } from '../../schema/validators'
import { purchasePaymentJournal, replaceJournalEntries, salePaymentJournal } from './accounting'

export const paymentsRouter = router({
  listBySale: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [invoice] = await ctx.db.select({ id: saleInvoices.id }).from(saleInvoices)
        .where(and(
          eq(saleInvoices.id, input.invoiceId),
          isNull(saleInvoices.deletedAt),
          ctx.user.branchId !== null ? eq(saleInvoices.branchId, ctx.user.branchId) : undefined,
        ))
        .limit(1)
      if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: 'Sale invoice not found' })
      return ctx.db.select().from(payments)
        .where(and(eq(payments.referenceType, 'sale'), eq(payments.referenceId, input.invoiceId)))
    }),

  listByPurchase: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [invoice] = await ctx.db.select({ id: purchaseInvoices.id }).from(purchaseInvoices)
        .where(and(
          eq(purchaseInvoices.id, input.invoiceId),
          isNull(purchaseInvoices.deletedAt),
          ctx.user.branchId !== null ? eq(purchaseInvoices.branchId, ctx.user.branchId) : undefined,
        ))
        .limit(1)
      if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: 'Purchase invoice not found' })
      return ctx.db.select().from(payments)
        .where(and(eq(payments.referenceType, 'purchase'), eq(payments.referenceId, input.invoiceId)))
    }),

  create: protectedProcedure
    .input(createPaymentSchema)
    .mutation(async ({ ctx, input }) => {
      // wrap payment + invoice-status update in a transaction
      return ctx.db.transaction(async (tx) => {
        const [payment] = await tx.insert(payments).values({
          ...input,
          createdBy: ctx.user.id,
        }).returning()

        // Update invoice amountPaid + status
        if (input.referenceType === 'sale') {
          const [inv] = await tx
            .select({ total: saleInvoices.total, amountPaid: saleInvoices.amountPaid, customerId: saleInvoices.customerId, deletedAt: saleInvoices.deletedAt, branchId: saleInvoices.branchId })
            .from(saleInvoices)
            .where(and(
              eq(saleInvoices.id, input.referenceId),
              ctx.user.branchId !== null ? eq(saleInvoices.branchId, ctx.user.branchId) : undefined,
            ))
            .limit(1)
          if (!inv) {
            throw new TRPCError({ code: 'NOT_FOUND', message: 'Sale invoice not found' })
          }
          if (inv.deletedAt) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot create payment for deleted invoice' })
          }
          const newPaid = inv.amountPaid + input.amount
          if (newPaid > inv.total) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: `Payment of ${input.amount} would exceed invoice total. Outstanding: ${inv.total - inv.amountPaid}` })
          }
          const status  = newPaid >= inv.total ? 'paid' : 'partial'
          await tx.update(saleInvoices).set({ amountPaid: newPaid, status }).where(eq(saleInvoices.id, input.referenceId))
          if (inv.customerId) {
            await tx.update(customers)
              .set({ balance: sql`${customers.balance} - ${input.amount}`, updatedAt: new Date().toISOString() })
              .where(eq(customers.id, inv.customerId))
          }
          await replaceJournalEntries(tx, salePaymentJournal({
            paymentId: payment!.id,
            paidAt: input.paidAt,
            amount: input.amount,
            method: input.method,
            invoiceId: input.referenceId,
            branchId: inv.branchId,
            createdBy: ctx.user.id,
          }))
        } else {
          const [inv] = await tx
            .select({ total: purchaseInvoices.total, amountPaid: purchaseInvoices.amountPaid, supplierId: purchaseInvoices.supplierId, deletedAt: purchaseInvoices.deletedAt, branchId: purchaseInvoices.branchId })
            .from(purchaseInvoices)
            .where(and(
              eq(purchaseInvoices.id, input.referenceId),
              ctx.user.branchId !== null ? eq(purchaseInvoices.branchId, ctx.user.branchId) : undefined,
            ))
            .limit(1)
          if (!inv) {
            throw new TRPCError({ code: 'NOT_FOUND', message: 'Purchase invoice not found' })
          }
          if (inv.deletedAt) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot create payment for deleted invoice' })
          }
          const newPaid = inv.amountPaid + input.amount
          if (newPaid > inv.total) {
            throw new TRPCError({ code: 'BAD_REQUEST', message: `Payment of ${input.amount} would exceed invoice total. Outstanding: ${inv.total - inv.amountPaid}` })
          }
          const status  = newPaid >= inv.total ? 'paid' : 'partial'
          await tx.update(purchaseInvoices).set({ amountPaid: newPaid, status }).where(eq(purchaseInvoices.id, input.referenceId))
          if (inv.supplierId) {
            await tx.update(suppliers)
              .set({ balance: sql`${suppliers.balance} - ${input.amount}`, updatedAt: new Date().toISOString() })
              .where(eq(suppliers.id, inv.supplierId))
          }
          await replaceJournalEntries(tx, purchasePaymentJournal({
            paymentId: payment!.id,
            paidAt: input.paidAt,
            amount: input.amount,
            method: input.method,
            invoiceId: input.referenceId,
            branchId: inv.branchId,
            createdBy: ctx.user.id,
          }))
        }

        // emit audit log entry
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '', action: 'create', entity: 'payment',
          entityId: payment!.id,
          newData: JSON.stringify({ referenceType: input.referenceType, referenceId: input.referenceId, amount: input.amount }),
        })

        return payment
      })
    }),
})
