import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { remindersRouter } from '../reminders'
import { customers, saleInvoices, branches, users } from '../../../schema/tables'
import { eq } from 'drizzle-orm'
import type { AuthUser } from '../../context'

const PAGE = { page: 1, perPage: 25, includeOptedOut: false }

function daysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10)
}
function daysAhead(n: number): string {
  return new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
}

describe('reminders router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    // audit-log inserts reference users(id) — seed the OWNER_USER row
    await db.insert(users).values({ id: 1, username: 'admin', passwordHash: 'x', displayName: 'Administrator', role: 'owner' })
  })

  it('listOverdue: includes only unpaid invoices past their due date', async () => {
    const [cust] = await db.insert(customers).values({ name: 'Late Payer', phone: '999' }).returning()
    await db.insert(saleInvoices).values([
      // overdue — should appear
      { invoiceNo: 'INV-1', customerId: cust!.id, invoiceDate: daysAgo(40), dueDate: daysAgo(10), status: 'partial', total: 10000, amountPaid: 2000 },
      // fully paid — excluded
      { invoiceNo: 'INV-2', customerId: cust!.id, invoiceDate: daysAgo(40), dueDate: daysAgo(10), status: 'paid', total: 5000, amountPaid: 5000 },
      // no due date — excluded
      { invoiceNo: 'INV-3', customerId: cust!.id, invoiceDate: daysAgo(40), status: 'confirmed', total: 5000, amountPaid: 0 },
      // due in the future — excluded
      { invoiceNo: 'INV-4', customerId: cust!.id, invoiceDate: daysAgo(1), dueDate: daysAhead(5), status: 'confirmed', total: 5000, amountPaid: 0 },
      // cancelled — excluded
      { invoiceNo: 'INV-5', customerId: cust!.id, invoiceDate: daysAgo(40), dueDate: daysAgo(10), status: 'cancelled', total: 5000, amountPaid: 0 },
    ])

    const caller = remindersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.listOverdue(PAGE)

    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.invoiceNo).toBe('INV-1')
    expect(result.rows[0]!.balance).toBe(8000)
    expect(result.rows[0]!.daysOverdue).toBeGreaterThanOrEqual(9)
    expect(result.summary.totalOutstanding).toBe(8000)
  })

  it('listOverdue: enforces branch isolation for branch-assigned users', async () => {
    const [branchA] = await db.insert(branches).values({ name: 'A', isDefault: false }).returning()
    const [branchB] = await db.insert(branches).values({ name: 'B', isDefault: false }).returning()
    await db.insert(saleInvoices).values([
      { invoiceNo: 'A-1', branchId: branchA!.id, invoiceDate: daysAgo(30), dueDate: daysAgo(5), status: 'confirmed', total: 1000, amountPaid: 0 },
      { invoiceNo: 'B-1', branchId: branchB!.id, invoiceDate: daysAgo(30), dueDate: daysAgo(5), status: 'confirmed', total: 2000, amountPaid: 0 },
    ])

    const branchUser: AuthUser = { ...OWNER_USER, branchId: branchA!.id }
    const result = await remindersRouter.createCaller(makeCtx(db, branchUser)).listOverdue(PAGE)

    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.invoiceNo).toBe('A-1')
  })

  it('listOverdue: hides opted-out customers unless includeOptedOut', async () => {
    const [optedOut] = await db.insert(customers).values({ name: 'Quiet', phone: '1', reminderOptOut: true }).returning()
    const [normal]   = await db.insert(customers).values({ name: 'Chatty', phone: '2' }).returning()
    await db.insert(saleInvoices).values([
      { invoiceNo: 'INV-A', customerId: optedOut!.id, invoiceDate: daysAgo(30), dueDate: daysAgo(5), status: 'confirmed', total: 1000, amountPaid: 0 },
      { invoiceNo: 'INV-B', customerId: normal!.id,   invoiceDate: daysAgo(30), dueDate: daysAgo(5), status: 'confirmed', total: 1000, amountPaid: 0 },
    ])

    const caller = remindersRouter.createCaller(makeCtx(db, OWNER_USER))

    const filtered = await caller.listOverdue(PAGE)
    expect(filtered.rows.map((r) => r.invoiceNo)).toEqual(['INV-B'])

    const all = await caller.listOverdue({ ...PAGE, includeOptedOut: true })
    expect(all.rows).toHaveLength(2)
  })

  it('setOptOut: flips the customer flag and reflects in listing', async () => {
    const [cust] = await db.insert(customers).values({ name: 'Flip', phone: '3' }).returning()
    await db.insert(saleInvoices).values({
      invoiceNo: 'INV-F', customerId: cust!.id, invoiceDate: daysAgo(30), dueDate: daysAgo(5), status: 'confirmed', total: 1000, amountPaid: 0,
    })

    const caller = remindersRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.setOptOut({ customerId: cust!.id, optOut: true })

    const [row] = await db.select({ optOut: customers.reminderOptOut }).from(customers).where(eq(customers.id, cust!.id))
    expect(row!.optOut).toBe(true)
    expect((await caller.listOverdue(PAGE)).rows).toHaveLength(0)
  })
})
