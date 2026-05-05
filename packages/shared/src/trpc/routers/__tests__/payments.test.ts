import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { paymentsRouter } from '../payments'
import { saleInvoicesRouter } from '../sale-invoices'
import { purchaseInvoicesRouter } from '../purchase-invoices'
import { users, customers, suppliers } from '../../../schema/tables'
import { eq } from 'drizzle-orm'

const lineItem = {
  productName:    'Widget',
  sku:            'W-001',
  unit:           'pcs',
  quantity:       2,
  sellingPrice:   1000,
  discountAmount: 0,
  taxRate:        0,
  sortOrder:      0,
}

const purchaseLineItem = {
  productName:    'Widget',
  sku:            'W-001',
  unit:           'pcs',
  quantity:       10,
  costPrice:      500,
  discountAmount: 0,
  taxRate:        0,
  sortOrder:      0,
}

describe('payments router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(users).values({
      id:           1,
      username:     'admin',
      passwordHash: 'hash',
      displayName:  'Administrator',
      role:         'owner',
      isActive:     true,
    })
  })

  async function createSaleInvoice(amountPaid = 0, customerId?: number) {
    const inv = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    return inv.create({ invoiceDate: '2025-01-15', customerId, items: [lineItem], amountPaid })
  }

  async function createPurchaseInvoice(amountPaid = 0, supplierId?: number) {
    const inv = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    return inv.create({ invoiceDate: '2025-01-15', supplierId, items: [purchaseLineItem], amountPaid })
  }

  // ── create ────────────────────────────────────────────────────────────────

  it('create: records payment and updates invoice amountPaid', async () => {
    const invoice = await createSaleInvoice()         // total = 2000, amountPaid = 0
    const caller  = paymentsRouter.createCaller(makeCtx(db, OWNER_USER))

    const payment = await caller.create({
      referenceType: 'sale',
      referenceId:   invoice!.id,
      amount:        1000,
      method:        'cash',
      paidAt:        '2025-01-15',
    })
    expect(payment!.amount).toBe(1000)
  })

  it('create: transitions invoice to partial when not fully paid', async () => {
    const invoice = await createSaleInvoice()         // total = 2000
    const caller  = paymentsRouter.createCaller(makeCtx(db, OWNER_USER))

    await caller.create({
      referenceType: 'sale',
      referenceId:   invoice!.id,
      amount:        1000,
      method:        'cash',
      paidAt:        '2025-01-15',
    })

    const invoiceCaller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const updated = await invoiceCaller.byId({ id: invoice!.id })
    expect(updated!.status).toBe('partial')
    expect(updated!.amountPaid).toBe(1000)
  })

  it('create: transitions invoice to paid when fully paid', async () => {
    const invoice = await createSaleInvoice()         // total = 2000
    const caller  = paymentsRouter.createCaller(makeCtx(db, OWNER_USER))

    await caller.create({
      referenceType: 'sale',
      referenceId:   invoice!.id,
      amount:        2000,
      method:        'cash',
      paidAt:        '2025-01-15',
    })

    const invoiceCaller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const updated = await invoiceCaller.byId({ id: invoice!.id })
    expect(updated!.status).toBe('paid')
  })

  it('create: reduces customer balance for sale payments', async () => {
    const [customer] = await db.insert(customers).values({
      name: 'Balance Customer',
      openingBalance: 1000,
      balance: 1000,
    }).returning()
    const invoice = await createSaleInvoice(500, customer!.id)
    const caller  = paymentsRouter.createCaller(makeCtx(db, OWNER_USER))

    let [row] = await db.select().from(customers).where(eq(customers.id, customer!.id)).limit(1)
    expect(row!.balance).toBe(2500)

    await caller.create({
      referenceType: 'sale',
      referenceId:   invoice!.id,
      amount:        500,
      method:        'cash',
      paidAt:        '2025-01-15',
    })

    ;[row] = await db.select().from(customers).where(eq(customers.id, customer!.id)).limit(1)
    expect(row!.balance).toBe(2000)

    const invoiceCaller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await invoiceCaller.delete({ id: invoice!.id })

    ;[row] = await db.select().from(customers).where(eq(customers.id, customer!.id)).limit(1)
    expect(row!.balance).toBe(1000)
  })

  it('create: reduces supplier balance for purchase payments', async () => {
    const [supplier] = await db.insert(suppliers).values({
      name: 'Balance Supplier',
      openingBalance: 1000,
      balance: 1000,
    }).returning()
    const invoice = await createPurchaseInvoice(1000, supplier!.id)
    const caller  = paymentsRouter.createCaller(makeCtx(db, OWNER_USER))

    let [row] = await db.select().from(suppliers).where(eq(suppliers.id, supplier!.id)).limit(1)
    expect(row!.balance).toBe(5000)

    await caller.create({
      referenceType: 'purchase',
      referenceId:   invoice!.id,
      amount:        500,
      method:        'cash',
      paidAt:        '2025-01-15',
    })

    ;[row] = await db.select().from(suppliers).where(eq(suppliers.id, supplier!.id)).limit(1)
    expect(row!.balance).toBe(4500)

    const invoiceCaller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await invoiceCaller.delete({ id: invoice!.id })

    ;[row] = await db.select().from(suppliers).where(eq(suppliers.id, supplier!.id)).limit(1)
    expect(row!.balance).toBe(1000)
  })

  it('create: requires authentication', async () => {
    const invoice = await createSaleInvoice()
    const caller  = paymentsRouter.createCaller(makeCtx(db, null))
    await expect(
      caller.create({
        referenceType: 'sale',
        referenceId:   invoice!.id,
        amount:        1000,
        method:        'cash',
        paidAt:        '2025-01-15',
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  // ── over-payment guard (Phase 10 bug #2 — FIXED) ───────────────────────────

  it('over-payment: throws BAD_REQUEST when payment exceeds invoice total', async () => {
    const invoice = await createSaleInvoice()         // total = 2000
    const caller  = paymentsRouter.createCaller(makeCtx(db, OWNER_USER))

    await expect(
      caller.create({
        referenceType: 'sale',
        referenceId:   invoice!.id,
        amount:        5000,  // over-payment
        method:        'cash',
        paidAt:        '2025-01-15',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  // ── deleted invoice guard (Phase 10 bug #6 — FIXED) ──────────────────────

  it('deleted invoice: throws BAD_REQUEST when creating payment for deleted invoice', async () => {
    const invoice = await createSaleInvoice()
    
    // Delete the invoice
    const invoiceCaller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await invoiceCaller.delete({ id: invoice!.id })

    // Try to create a payment
    const caller = paymentsRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(
      caller.create({
        referenceType: 'sale',
        referenceId:   invoice!.id,
        amount:        1000,
        method:        'cash',
        paidAt:        '2025-01-15',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST', message: /deleted invoice/ })
  })

  // ── listBySale ────────────────────────────────────────────────────────────

  it('listBySale: returns payments for a sale invoice', async () => {
    const invoice = await createSaleInvoice()
    const caller  = paymentsRouter.createCaller(makeCtx(db, OWNER_USER))

    await caller.create({
      referenceType: 'sale',
      referenceId:   invoice!.id,
      amount:        500,
      method:        'cash',
      paidAt:        '2025-01-15',
    })

    const list = await caller.listBySale({ invoiceId: invoice!.id })
    expect(list).toHaveLength(1)
    expect(list[0]!.amount).toBe(500)
  })
})
