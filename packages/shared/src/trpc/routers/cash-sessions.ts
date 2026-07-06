import { z } from 'zod'
import { TRPCError } from '@trpc/server'
import { and, desc, eq, gte, isNull, sql } from 'drizzle-orm'
import { router, protectedProcedure } from '../init'
import { cashSessions, payments, saleInvoices, purchaseInvoices, expenses, auditLogs } from '../../schema/tables'
import { paginationSchema } from '../../schema/validators'
import type { AppContext } from '../context'

/**
 * POS day-close (Z-report).
 * A session belongs to a branch scope: the user's branch, or the whole
 * business for all-branch users (branchId = null). Expected cash =
 * opening float + cash sale payments − cash purchase payments − cash
 * expenses recorded while the session was open.
 */

function scopeCondition(branchId: number | null) {
  return branchId === null ? isNull(cashSessions.branchId) : eq(cashSessions.branchId, branchId)
}

async function computeCashTotals(
  db: AppContext['db'],
  branchId: number | null,
  since: string,
): Promise<{ cashSales: number; cashPurchases: number; cashExpenses: number }> {
  const amountSum = sql<number>`coalesce(sum(${payments.amount}), 0)`

  const [saleRows, purchaseRows, expenseRows] = await Promise.all([
    db.select({ total: amountSum })
      .from(payments)
      .innerJoin(saleInvoices, eq(payments.referenceId, saleInvoices.id))
      .where(and(
        eq(payments.referenceType, 'sale'),
        eq(payments.method, 'cash'),
        gte(payments.createdAt, since),
        branchId !== null ? eq(saleInvoices.branchId, branchId) : undefined,
      )),
    db.select({ total: amountSum })
      .from(payments)
      .innerJoin(purchaseInvoices, eq(payments.referenceId, purchaseInvoices.id))
      .where(and(
        eq(payments.referenceType, 'purchase'),
        eq(payments.method, 'cash'),
        gte(payments.createdAt, since),
        branchId !== null ? eq(purchaseInvoices.branchId, branchId) : undefined,
      )),
    db.select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)` })
      .from(expenses)
      .where(and(
        eq(expenses.method, 'cash'),
        gte(expenses.createdAt, since),
        branchId !== null ? eq(expenses.branchId, branchId) : undefined,
      )),
  ])

  return {
    cashSales:     saleRows[0]?.total ?? 0,
    cashPurchases: purchaseRows[0]?.total ?? 0,
    cashExpenses:  expenseRows[0]?.total ?? 0,
  }
}

export const cashSessionsRouter = router({
  /** The open session for the caller's branch scope, with live cash totals. */
  current: protectedProcedure.query(async ({ ctx }) => {
    const [session] = await ctx.db.select().from(cashSessions)
      .where(and(eq(cashSessions.status, 'open'), scopeCondition(ctx.user.branchId)))
      .limit(1)
    if (!session) return null
    const totals = await computeCashTotals(ctx.db, ctx.user.branchId, session.openedAt)
    const expectedCash = session.openingFloat + totals.cashSales - totals.cashPurchases - totals.cashExpenses
    return { ...session, ...totals, expectedCash }
  }),

  open: protectedProcedure
    .input(z.object({
      openingFloat: z.number().int().min(0),
      notes:        z.string().max(500).default(''),
    }))
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db.select({ id: cashSessions.id }).from(cashSessions)
        .where(and(eq(cashSessions.status, 'open'), scopeCondition(ctx.user.branchId)))
        .limit(1)
      if (existing) {
        throw new TRPCError({ code: 'CONFLICT', message: 'A cash session is already open. Close it before opening a new one.' })
      }
      const [session] = await ctx.db.insert(cashSessions).values({
        branchId:     ctx.user.branchId,
        openingFloat: input.openingFloat,
        notes:        input.notes,
        openedBy:     ctx.user.id,
      }).returning()
      await ctx.db.insert(auditLogs).values({
        userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '',
        action: 'create', entity: 'cash_session', entityId: session!.id,
        newData: JSON.stringify({ openingFloat: input.openingFloat }),
      })
      return session
    }),

  close: protectedProcedure
    .input(z.object({
      countedCash: z.number().int().min(0),
      notes:       z.string().max(500).default(''),
    }))
    .mutation(async ({ ctx, input }) => {
      const [session] = await ctx.db.select().from(cashSessions)
        .where(and(eq(cashSessions.status, 'open'), scopeCondition(ctx.user.branchId)))
        .limit(1)
      if (!session) throw new TRPCError({ code: 'NOT_FOUND', message: 'No open cash session to close' })

      const totals = await computeCashTotals(ctx.db, ctx.user.branchId, session.openedAt)
      const expectedCash = session.openingFloat + totals.cashSales - totals.cashPurchases - totals.cashExpenses
      const variance     = input.countedCash - expectedCash

      const [closed] = await ctx.db.update(cashSessions).set({
        status:        'closed',
        cashSales:     totals.cashSales,
        cashPurchases: totals.cashPurchases,
        cashExpenses:  totals.cashExpenses,
        expectedCash,
        countedCash:   input.countedCash,
        variance,
        notes:         input.notes || session.notes,
        closedBy:      ctx.user.id,
        closedAt:      new Date().toISOString(),
      }).where(eq(cashSessions.id, session.id)).returning()

      await ctx.db.insert(auditLogs).values({
        userId: ctx.user.id, ipAddress: ctx.requestIp ?? '', userAgent: ctx.userAgent ?? '',
        action: 'update', entity: 'cash_session', entityId: session.id,
        newData: JSON.stringify({ expectedCash, countedCash: input.countedCash, variance }),
      })
      return closed
    }),

  /** Closed-session history (Z-report archive), branch-scoped. */
  list: protectedProcedure
    .input(paginationSchema)
    .query(async ({ ctx, input }) => {
      const { page, perPage } = input
      const where = and(
        eq(cashSessions.status, 'closed'),
        ctx.user.branchId !== null ? eq(cashSessions.branchId, ctx.user.branchId) : undefined,
      )
      const [rows, countRows] = await Promise.all([
        ctx.db.select().from(cashSessions).where(where)
          .orderBy(desc(cashSessions.closedAt))
          .limit(perPage).offset((page - 1) * perPage),
        ctx.db.select({ count: sql<number>`count(*)` }).from(cashSessions).where(where),
      ])
      return { rows, total: countRows[0]?.count ?? 0 }
    }),
})
