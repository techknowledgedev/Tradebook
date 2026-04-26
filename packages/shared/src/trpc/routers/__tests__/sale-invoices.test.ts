import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, CASHIER_USER, type TestDB } from '../../../test/db'
import { saleInvoicesRouter } from '../sale-invoices'
import { users, products } from '../../../schema/tables'

/** Minimal valid line item for tests */
const lineItem = {
  productName:    'Widget',
  sku:            'W-001',
  unit:           'pcs',
  quantity:       2,
  sellingPrice:   1000,  // Rs 10.00 in paisa
  discountAmount: 0,
  taxRate:        0,
  sortOrder:      0,
}

describe('sale-invoices router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    // User with id=1 must exist for createdBy FK
    await db.insert(users).values({
      id:           1,
      username:     'admin',
      passwordHash: 'hash',
      displayName:  'Administrator',
      role:         'owner',
      isActive:     true,
    })
  })

  // ── create ────────────────────────────────────────────────────────────────

  it('create: inserts invoice and returns row', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({
      invoiceDate: '2025-01-15',
      items:       [lineItem],
    })
    expect(inv!.id).toBeGreaterThan(0)
    expect(inv!.invoiceNo).toMatch(/^INV-\d+$/)
  })

  it('create: invoice numbers are sequential', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv1 = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    const inv2 = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    expect(inv1!.invoiceNo).toBe('INV-00001')
    expect(inv2!.invoiceNo).toBe('INV-00002')
  })

  it('create: calculates totals correctly', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    // 2 units @ Rs 10.00 each = Rs 20.00 = 2000 paisa
    const inv = await caller.create({
      invoiceDate: '2025-01-15',
      items:       [{ ...lineItem, quantity: 2, sellingPrice: 1000 }],
    })
    expect(inv!.total).toBe(2000)
    expect(inv!.subtotal).toBe(2000)
  })

  it('create: status is paid when full amount received', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({
      invoiceDate:  '2025-01-15',
      items:        [lineItem],  // total = 2000
      cashReceived: 2000,
    })
    expect(inv!.status).toBe('paid')
    expect(inv!.amountPaid).toBe(2000)
  })

  it('create: status is partial when partial amount paid', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({
      invoiceDate: '2025-01-15',
      items:       [lineItem],  // total = 2000
      amountPaid:  500,
    })
    expect(inv!.status).toBe('partial')
  })

  it('create: status is confirmed when nothing paid', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({
      invoiceDate: '2025-01-15',
      items:       [lineItem],
    })
    expect(inv!.status).toBe('confirmed')
  })

  it('create: decrements product inventory', async () => {
    // Seed a product with quantity=10
    await db.insert(products).values({
      id:           1,
      sku:          'W-001',
      name:         'Widget',
      costPrice:    500,
      sellingPrice: 1000,
      quantity:     10,
      createdBy:    1,
    })
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.create({
      invoiceDate: '2025-01-15',
      items:       [{ ...lineItem, productId: 1, quantity: 3 }],
    })
    const [updated] = await db.select().from(products).limit(1)
    expect(updated!.quantity).toBe(7)
  })

  it('create: requires authentication', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, null))
    await expect(
      caller.create({ invoiceDate: '2025-01-15', items: [lineItem] }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  // ── list ──────────────────────────────────────────────────────────────────

  it('list: returns empty on fresh db', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({})
    expect(result.total).toBe(0)
    expect(result.rows).toHaveLength(0)
  })

  it('list: returns created invoices', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    await caller.create({ invoiceDate: '2025-01-16', items: [lineItem] })
    const result = await caller.list({})
    expect(result.total).toBe(2)
  })

  it('list: excludes soft-deleted invoices', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    await caller.delete({ id: inv!.id })
    const result = await caller.list({})
    expect(result.total).toBe(0)
  })

  // ── byId ─────────────────────────────────────────────────────────────────

  it('byId: returns invoice with items', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const created = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    const found = await caller.byId({ id: created!.id })
    expect(found!.invoiceNo).toBe(created!.invoiceNo)
    expect(found!.items).toHaveLength(1)
    expect(found!.items[0]!.productName).toBe('Widget')
  })

  it('byId: returns null for missing id', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    expect(await caller.byId({ id: 9999 })).toBeNull()
  })

  // ── delete (soft) ─────────────────────────────────────────────────────────

  it('delete: soft-deletes invoice and sets status to cancelled', async () => {
    const caller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    const result = await caller.delete({ id: inv!.id })
    expect(result.success).toBe(true)

    const found = await caller.byId({ id: inv!.id })
    expect(found!.deletedAt).not.toBeNull()
    expect(found!.status).toBe('cancelled')
  })
})
