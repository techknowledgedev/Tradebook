import { z } from 'zod'
import { eq, desc, and, gte, lte, like, sql, isNull, inArray } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure } from '../init'
import { auditLogs, users, saleInvoices, payments, customers, saleReturns } from '../../schema/tables'

type TimelineItem = {
  id: string
  type: 'invoice' | 'payment' | 'return' | 'customer'
  action: string
  title: string
  description: string
  amount?: number
  createdAt: string
  user?: string | null
}

function displayUser(row: { displayName?: string | null; username?: string | null }): string | null {
  return row.displayName ?? row.username ?? null
}

function parseAuditData(raw: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

function auditTimelineItem(row: {
  id: number
  action: string
  entity: string
  entityId: number | null
  oldData: string | null
  newData: string | null
  createdAt: string
  username: string | null
  displayName: string | null
}): TimelineItem {
  const next = parseAuditData(row.newData)
  const prev = parseAuditData(row.oldData)
  const invoiceNo = (next.invoiceNo ?? prev.invoiceNo ?? `#${row.entityId ?? row.id}`) as string
  const total = typeof next.total === 'number' ? next.total : typeof prev.total === 'number' ? prev.total : undefined
  const status = (next.status ?? prev.status) as string | undefined
  const title = row.action === 'create'
    ? `Invoice ${invoiceNo} created`
    : row.action === 'update'
      ? `Invoice ${invoiceNo} updated`
      : `Invoice ${invoiceNo} cancelled`
  return {
    id:          `audit-${row.id}`,
    type:        'invoice',
    action:      row.action,
    title,
    description: status ? `Status: ${status}` : row.entity,
    amount:      total,
    createdAt:   row.createdAt,
    user:        displayUser(row),
  }
}

export const auditLogsRouter = router({
  // restrict audit log listing to admins only
  list: adminProcedure
    .input(z.object({
      page:    z.number().int().positive().default(1),
      perPage: z.number().int().min(10).max(200).default(50),
      from:      z.string().optional(),
      to:        z.string().optional(),
      action:    z.string().optional(),
      entity:    z.string().optional(),
      userId:    z.number().int().positive().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const { page, perPage, from, to, action, entity, userId } = input
      const offset = (page - 1) * perPage

      const where = and(
        from   ? gte(auditLogs.createdAt, from)   : undefined,
        to     ? lte(auditLogs.createdAt, to + 'T23:59:59') : undefined,
        action ? like(auditLogs.action, `%${action}%`) : undefined,
        entity ? eq(auditLogs.entity, entity)          : undefined,
        userId ? eq(auditLogs.userId, userId)           : undefined,
      )

      const [rows, countRows] = await Promise.all([
        ctx.db
          .select({
            id:          auditLogs.id,
            action:      auditLogs.action,
            entity:      auditLogs.entity,
            entityId:    auditLogs.entityId,
            oldData:     auditLogs.oldData,
            newData:     auditLogs.newData,
            ipAddress:   auditLogs.ipAddress,
            createdAt:   auditLogs.createdAt,
            username:    users.username,
            displayName: users.displayName,
          })
          .from(auditLogs)
          .leftJoin(users, eq(auditLogs.userId, users.id))
          .where(where)
          .orderBy(desc(auditLogs.id))
          .limit(perPage)
          .offset(offset),
        // use count(*) aggregate instead of loading all IDs into memory
        ctx.db
          .select({ count: sql<number>`count(*)` })
          .from(auditLogs)
          .where(where),
      ])

      return {
        rows,
        total: countRows[0]?.count ?? 0,
        page,
        perPage,
      }
    }),

  /** Purge old audit logs (admin only) */
  purge: adminProcedure
    .input(z.object({ before: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.delete(auditLogs).where(lte(auditLogs.createdAt, input.before))
      return { success: true }
    }),

  saleTimeline: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [invoice] = await ctx.db.select({
        id: saleInvoices.id,
        branchId: saleInvoices.branchId,
      }).from(saleInvoices).where(and(
        eq(saleInvoices.id, input.invoiceId),
        isNull(saleInvoices.deletedAt),
        ctx.user.branchId !== null ? eq(saleInvoices.branchId, ctx.user.branchId) : undefined,
      )).limit(1)
      if (!invoice) return []

      const [auditRows, paymentRows, returnRows] = await Promise.all([
        ctx.db.select({
          id: auditLogs.id,
          action: auditLogs.action,
          entity: auditLogs.entity,
          entityId: auditLogs.entityId,
          oldData: auditLogs.oldData,
          newData: auditLogs.newData,
          createdAt: auditLogs.createdAt,
          username: users.username,
          displayName: users.displayName,
        }).from(auditLogs)
          .leftJoin(users, eq(auditLogs.userId, users.id))
          .where(and(eq(auditLogs.entity, 'sale_invoice'), eq(auditLogs.entityId, input.invoiceId))),
        ctx.db.select({
          id: payments.id,
          amount: payments.amount,
          method: payments.method,
          reference: payments.reference,
          paidAt: payments.paidAt,
          createdAt: payments.createdAt,
          username: users.username,
          displayName: users.displayName,
        }).from(payments)
          .leftJoin(users, eq(payments.createdBy, users.id))
          .where(and(eq(payments.referenceType, 'sale'), eq(payments.referenceId, input.invoiceId))),
        ctx.db.select({
          id: saleReturns.id,
          returnNo: saleReturns.returnNo,
          total: saleReturns.total,
          reason: saleReturns.reason,
          createdAt: saleReturns.createdAt,
          username: users.username,
          displayName: users.displayName,
        }).from(saleReturns)
          .leftJoin(users, eq(saleReturns.createdBy, users.id))
          .where(eq(saleReturns.invoiceId, input.invoiceId)),
      ])

      const items: TimelineItem[] = [
        ...auditRows.map(auditTimelineItem),
        ...paymentRows.map((row): TimelineItem => ({
          id:          `payment-${row.id}`,
          type:        'payment',
          action:      'create',
          title:       `Payment recorded`,
          description: [row.method, row.reference].filter(Boolean).join(' · ') || 'Payment',
          amount:      row.amount,
          createdAt:   row.createdAt ?? row.paidAt,
          user:        displayUser(row),
        })),
        ...returnRows.map((row): TimelineItem => ({
          id:          `return-${row.id}`,
          type:        'return',
          action:      'create',
          title:       `Return ${row.returnNo} created`,
          description: row.reason || 'Sale return',
          amount:      row.total,
          createdAt:   row.createdAt,
          user:        displayUser(row),
        })),
      ]
      return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    }),

  customerTimeline: protectedProcedure
    .input(z.object({ customerId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const [customer] = await ctx.db.select({
        id: customers.id,
        name: customers.name,
        openingBalance: customers.openingBalance,
        createdAt: customers.createdAt,
      }).from(customers).where(and(
        eq(customers.id, input.customerId),
        isNull(customers.deletedAt),
        ctx.user.branchId !== null ? eq(customers.branchId, ctx.user.branchId) : undefined,
      )).limit(1)
      if (!customer) return []

      const invoices = await ctx.db.select({ id: saleInvoices.id }).from(saleInvoices).where(and(
        eq(saleInvoices.customerId, input.customerId),
        ctx.user.branchId !== null ? eq(saleInvoices.branchId, ctx.user.branchId) : undefined,
      ))
      const invoiceIds = invoices.map((row) => row.id)

      const [auditRows, paymentRows, returnRows] = invoiceIds.length === 0
        ? [[], [], []] as const
        : await Promise.all([
          ctx.db.select({
            id: auditLogs.id,
            action: auditLogs.action,
            entity: auditLogs.entity,
            entityId: auditLogs.entityId,
            oldData: auditLogs.oldData,
            newData: auditLogs.newData,
            createdAt: auditLogs.createdAt,
            username: users.username,
            displayName: users.displayName,
          }).from(auditLogs)
            .leftJoin(users, eq(auditLogs.userId, users.id))
            .where(and(eq(auditLogs.entity, 'sale_invoice'), inArray(auditLogs.entityId, invoiceIds))),
          ctx.db.select({
            id: payments.id,
            amount: payments.amount,
            method: payments.method,
            reference: payments.reference,
            paidAt: payments.paidAt,
            createdAt: payments.createdAt,
            username: users.username,
            displayName: users.displayName,
          }).from(payments)
            .leftJoin(users, eq(payments.createdBy, users.id))
            .where(and(eq(payments.referenceType, 'sale'), inArray(payments.referenceId, invoiceIds))),
          ctx.db.select({
            id: saleReturns.id,
            returnNo: saleReturns.returnNo,
            total: saleReturns.total,
            reason: saleReturns.reason,
            createdAt: saleReturns.createdAt,
            username: users.username,
            displayName: users.displayName,
          }).from(saleReturns)
            .leftJoin(users, eq(saleReturns.createdBy, users.id))
            .where(inArray(saleReturns.invoiceId, invoiceIds)),
        ])

      const items: TimelineItem[] = [
        {
          id:          `customer-${customer.id}`,
          type:        'customer',
          action:      'create',
          title:       `${customer.name} added`,
          description: customer.openingBalance ? 'Opening balance recorded' : 'Customer profile created',
          amount:      customer.openingBalance || undefined,
          createdAt:   customer.createdAt,
          user:        null,
        },
        ...auditRows.map(auditTimelineItem),
        ...paymentRows.map((row): TimelineItem => ({
          id:          `payment-${row.id}`,
          type:        'payment',
          action:      'create',
          title:       'Payment recorded',
          description: [row.method, row.reference].filter(Boolean).join(' · ') || 'Payment',
          amount:      row.amount,
          createdAt:   row.createdAt ?? row.paidAt,
          user:        displayUser(row),
        })),
        ...returnRows.map((row): TimelineItem => ({
          id:          `return-${row.id}`,
          type:        'return',
          action:      'create',
          title:       `Return ${row.returnNo} created`,
          description: row.reason || 'Sale return',
          amount:      row.total,
          createdAt:   row.createdAt,
          user:        displayUser(row),
        })),
      ]
      return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    }),
})
