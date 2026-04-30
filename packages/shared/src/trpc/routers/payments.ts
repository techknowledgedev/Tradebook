import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { eq, and, isNull } from 'drizzle-orm'
import { router, protectedProcedure } from '../init'
import { payments, saleInvoices, purchaseInvoices, auditLogs } from '../../schema/tables'
import { createPaymentSchema } from '../../schema/validators'

export const paymentsRouter = router({
  listBySale: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      return ctx.db.select().from(payments)
        .where(and(eq(payments.referenceType, 'sale'), eq(payments.referenceId, input.invoiceId)))
    }),

  listByPurchase: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      return ctx.db.select().from(payments)
        .where(and(eq(payments.referenceType, 'purchase'), eq(payments.referenceId, input.invoiceId)))
    }),

  create: protectedProcedure
    .input(createPaymentSchema)
    .mutation(async ({ ctx, input }) => {
      // CRIT-1: wrap payment + invoice-status update in a transaction
      return ctx.db.transaction(async (tx) => {
        const [payment] = await tx.insert(payments).values({
          ...input,
          createdBy: ctx.user.id,
        }).returning()

        // Update invoice amountPaid + status
        if (input.referenceType === 'sale') {
          const [inv] = await tx
            .select({ total: saleInvoices.total, amountPaid: saleInvoices.amountPaid, deletedAt: saleInvoices.deletedAt })
            .from(saleInvoices).where(eq(saleInvoices.id, input.referenceId)).limit(1)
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
        } else {
          const [inv] = await tx
            .select({ total: purchaseInvoices.total, amountPaid: purchaseInvoices.amountPaid, deletedAt: purchaseInvoices.deletedAt })
            .from(purchaseInvoices).where(eq(purchaseInvoices.id, input.referenceId)).limit(1)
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
        }

        // MED-5: emit audit log entry
        await tx.insert(auditLogs).values({
          userId: ctx.user.id, action: 'create', entity: 'payment',
          entityId: payment!.id,
          newData: JSON.stringify({ referenceType: input.referenceType, referenceId: input.referenceId, amount: input.amount }),
        })

        return payment
      })
    }),
})
