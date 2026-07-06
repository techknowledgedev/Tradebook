import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { and, asc, eq, isNull, isNotNull, lt, notInArray, sql } from 'drizzle-orm'
import { router, protectedProcedure } from '../init'
import { saleInvoices, customers, auditLogs } from '../../schema/tables'

/**
 * Payment reminders — overdue-invoice dunning.
 * An invoice is overdue when it is not deleted/cancelled/draft/paid, has an
 * outstanding balance, and its due date has passed. Customers can opt out of
 * automated reminders (customers.reminderOptOut).
 */
export const remindersRouter = router({
  listOverdue: protectedProcedure
    .input(z.object({
      page:            z.number().int().min(1).default(1),
      perPage:         z.number().int().min(1).max(100).default(25),
      includeOptedOut: z.boolean().default(false),
    }))
    .query(async ({ ctx, input }) => {
      const today = new Date().toISOString().slice(0, 10)
      const conditions = [
        isNull(saleInvoices.deletedAt),
        notInArray(saleInvoices.status, ['cancelled', 'draft', 'paid']),
        sql`${saleInvoices.total} > ${saleInvoices.amountPaid}`,
        isNotNull(saleInvoices.dueDate),
        lt(saleInvoices.dueDate, today),
      ]
      if (ctx.user.branchId !== null) conditions.push(eq(saleInvoices.branchId, ctx.user.branchId))
      if (!input.includeOptedOut) {
        // customers joined via LEFT JOIN — keep invoices with no customer,
        // exclude only explicit opt-outs
        conditions.push(sql`coalesce(${customers.reminderOptOut}, 0) = 0`)
      }
      const where = and(...conditions)

      const baseQuery = ctx.db
        .select({
          invoiceId:      saleInvoices.id,
          invoiceNo:      saleInvoices.invoiceNo,
          invoiceDate:    saleInvoices.invoiceDate,
          dueDate:        saleInvoices.dueDate,
          total:          saleInvoices.total,
          amountPaid:     saleInvoices.amountPaid,
          customerId:     saleInvoices.customerId,
          customerName:   customers.name,
          customerPhone:  customers.phone,
          reminderOptOut: customers.reminderOptOut,
        })
        .from(saleInvoices)
        .leftJoin(customers, eq(saleInvoices.customerId, customers.id))

      const [rows, countRows, sumRows] = await Promise.all([
        baseQuery.where(where)
          .orderBy(asc(saleInvoices.dueDate))
          .limit(input.perPage)
          .offset((input.page - 1) * input.perPage),
        ctx.db.select({ count: sql<number>`count(*)` })
          .from(saleInvoices)
          .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
          .where(where),
        ctx.db.select({ outstanding: sql<number>`coalesce(sum(${saleInvoices.total} - ${saleInvoices.amountPaid}), 0)` })
          .from(saleInvoices)
          .leftJoin(customers, eq(saleInvoices.customerId, customers.id))
          .where(where),
      ])

      const nowMs = Date.parse(today)
      return {
        rows: rows.map((r) => ({
          ...r,
          balance:        r.total - r.amountPaid,
          daysOverdue:    r.dueDate ? Math.max(0, Math.floor((nowMs - Date.parse(r.dueDate)) / 86_400_000)) : 0,
          reminderOptOut: !!r.reminderOptOut,
        })),
        total: countRows[0]?.count ?? 0,
        summary: {
          count:            countRows[0]?.count ?? 0,
          totalOutstanding: sumRows[0]?.outstanding ?? 0,
        },
      }
    }),

  setOptOut: protectedProcedure
    .input(z.object({
      customerId: z.number().int().positive(),
      optOut:     z.boolean(),
    }))
    .mutation(async ({ ctx, input }) => {
      const branchGuard = ctx.user.branchId !== null ? eq(customers.branchId, ctx.user.branchId) : undefined
      const [updated] = await ctx.db.update(customers)
        .set({ reminderOptOut: input.optOut, updatedAt: new Date().toISOString() })
        .where(and(eq(customers.id, input.customerId), branchGuard))
        .returning({ id: customers.id })
      if (!updated) throw new TRPCError({ code: 'NOT_FOUND', message: 'Customer not found' })
      await ctx.db.insert(auditLogs).values({
        userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '',
        action: 'update', entity: 'customer', entityId: input.customerId,
        newData: JSON.stringify({ reminderOptOut: input.optOut }),
      })
      return { success: true }
    }),
})
