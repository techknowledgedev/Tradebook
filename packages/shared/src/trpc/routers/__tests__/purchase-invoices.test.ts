import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { purchaseInvoicesRouter } from '../purchase-invoices'
import { users, products, purchaseInvoices } from '../../../schema/tables'
import { eq } from 'drizzle-orm'

const lineItem = {
  productName: 'Widget',
  sku:         'W-001',
  unit:        'pcs',
  quantity:    10,
  costPrice:   500,  // Rs 5.00 in paisa
  discountAmount: 0,
  taxRate:     0,
  sortOrder:   0,
}

describe('purchase-invoices router', () => {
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

  // ── create ────────────────────────────────────────────────────────────────

  it('create: inserts invoice and returns row', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({
      invoiceDate: '2025-01-15',
      items:       [lineItem],
    })
    expect(inv!.id).toBeGreaterThan(0)
    expect(inv!.invoiceNo).toMatch(/^PO-\d+$/)
  })

  it('create: invoice numbers are sequential', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv1 = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    const inv2 = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    expect(inv1!.invoiceNo).toBe('PO-00001')
    expect(inv2!.invoiceNo).toBe('PO-00002')
  })

  it('create: calculates totals correctly', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    // 10 units @ Rs 5.00 each = Rs 50.00 = 5000 paisa
    const inv = await caller.create({
      invoiceDate: '2025-01-15',
      items:       [{ ...lineItem, quantity: 10, costPrice: 500 }],
    })
    expect(inv!.total).toBe(5000)
    expect(inv!.subtotal).toBe(5000)
  })

  it('create: status is paid when full amount paid', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({
      invoiceDate: '2025-01-15',
      items:       [lineItem],  // total = 5000
      amountPaid:  5000,
    })
    expect(inv!.status).toBe('paid')
    expect(inv!.amountPaid).toBe(5000)
  })

  it('create: status is partial when partial amount paid', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({
      invoiceDate: '2025-01-15',
      items:       [lineItem],
      amountPaid:  2000,
    })
    expect(inv!.status).toBe('partial')
  })

  it('create: status is confirmed when nothing paid', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({
      invoiceDate: '2025-01-15',
      items:       [lineItem],
    })
    expect(inv!.status).toBe('confirmed')
  })

  it('create: increments product inventory', async () => {
    // Seed a product with quantity=5
    await db.insert(products).values({
      id:           1,
      sku:          'W-001',
      name:         'Widget',
      costPrice:    400,
      sellingPrice: 1000,
      quantity:     5,
      createdBy:    1,
    })
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.create({
      invoiceDate: '2025-01-15',
      items:       [{ ...lineItem, productId: 1, quantity: 10 }],
    })
    const [updated] = await db.select().from(products).limit(1)
    expect(updated!.quantity).toBe(15)
  })

  it('create: updates product costPrice', async () => {
    await db.insert(products).values({
      id:           1,
      sku:          'W-001',
      name:         'Widget',
      costPrice:    400,
      sellingPrice: 1000,
      quantity:     5,
      createdBy:    1,
    })
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.create({
      invoiceDate: '2025-01-15',
      items:       [{ ...lineItem, productId: 1, costPrice: 600 }],
    })
    const [updated] = await db.select().from(products).limit(1)
    expect(updated!.costPrice).toBe(600)
  })

  it('create: requires authentication', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, null))
    await expect(
      caller.create({ invoiceDate: '2025-01-15', items: [lineItem] }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  // ── list ──────────────────────────────────────────────────────────────────

  it('list: returns empty on fresh db', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({})
    expect(result.total).toBe(0)
    expect(result.rows).toHaveLength(0)
  })

  it('list: returns created invoices', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    await caller.create({ invoiceDate: '2025-01-16', items: [lineItem] })
    const result = await caller.list({})
    expect(result.total).toBe(2)
  })

  it('list: excludes soft-deleted invoices', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    await caller.delete({ id: inv!.id })
    const result = await caller.list({})
    expect(result.total).toBe(0)
  })

  // ── byId ─────────────────────────────────────────────────────────────────

  it('byId: returns invoice with items', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const created = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    const found = await caller.byId({ id: created!.id })
    expect(found!.invoiceNo).toBe(created!.invoiceNo)
    expect(found!.items).toHaveLength(1)
    expect(found!.items[0]!.productName).toBe('Widget')
  })

  it('byId: returns null for missing id', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    expect(await caller.byId({ id: 9999 })).toBeNull()
  })

  // ── delete (soft) ─────────────────────────────────────────────────────────

  it('delete: soft-deletes invoice and sets status to cancelled', async () => {
    const caller = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv = await caller.create({ invoiceDate: '2025-01-15', items: [lineItem] })
    const result = await caller.delete({ id: inv!.id })
    expect(result.success).toBe(true)

    const found = await caller.byId({ id: inv!.id })
    expect(found).toBeNull()
    const [raw] = await db.select().from(purchaseInvoices).where(eq(purchaseInvoices.id, inv!.id)).limit(1)
    expect(raw!.deletedAt).not.toBeNull()
    expect(raw!.status).toBe('cancelled')
  })
})
