import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { saleReturnsRouter } from '../sale-returns'
import { saleInvoicesRouter } from '../sale-invoices'
import { users, products } from '../../../schema/tables'

const lineItem = {
  productName:    'Widget',
  sku:            'W-001',
  unit:           'pcs',
  quantity:       5,
  sellingPrice:   1000,
  discountAmount: 0,
  taxRate:        0,
  sortOrder:      0,
}

describe('sale-returns router', () => {
  let db: TestDB
  let invoiceId: number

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
    // Create a sale invoice that sold 5 units
    const invCaller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv       = await invCaller.create({
      invoiceDate:  '2025-01-15',
      items:        [{ ...lineItem, productId: 1, quantity: 5 }],
    })
    invoiceId = inv!.id
  })

  // ── create ────────────────────────────────────────────────────────────────

  it('create: creates a return and returns row', async () => {
    const caller = saleReturnsRouter.createCaller(makeCtx(db, OWNER_USER))
    const ret = await caller.create({
      invoiceId,
      returnDate: '2025-01-16',
      reason:     'Defective',
      items:      [{ productId: 1, productName: 'Widget', sku: 'W-001', unit: 'pcs', quantity: 2, unitPrice: 1000 }],
    })
    expect(ret!.id).toBeGreaterThan(0)
    expect(ret!.returnNo).toMatch(/^RET-\d+$/)
    expect(ret!.total).toBe(2000)
  })

  it('create: restores inventory for returned items', async () => {
    const caller = saleReturnsRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.create({
      invoiceId,
      returnDate: '2025-01-16',
      reason:     'Defective',
      items:      [{ productId: 1, productName: 'Widget', sku: 'W-001', unit: 'pcs', quantity: 3, unitPrice: 1000 }],
    })
    // After creating invoice (sold 5 from qty=10 → 5), then returning 3 → 8
    const [p] = await db.select().from(products).limit(1)
    expect(p!.quantity).toBe(8)
  })

  it('create: marks sale invoice as returned', async () => {
    const caller    = saleReturnsRouter.createCaller(makeCtx(db, OWNER_USER))
    const invCaller = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))

    await caller.create({
      invoiceId,
      returnDate: '2025-01-16',
      reason:     'Customer changed mind',
      items:      [{ productId: 1, productName: 'Widget', sku: 'W-001', unit: 'pcs', quantity: 5, unitPrice: 1000 }],
    })

    const inv = await invCaller.byId({ id: invoiceId })
    expect(inv!.status).toBe('returned')
  })

  it('create: requires authentication', async () => {
    const caller = saleReturnsRouter.createCaller(makeCtx(db, null))
    await expect(
      caller.create({
        invoiceId,
        returnDate: '2025-01-16',
        reason:     'Test',
        items:      [{ productName: 'Widget', sku: 'W-001', unit: 'pcs', quantity: 1, unitPrice: 1000 }],
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  // ── max-qty guard (Phase 10 bug #1 — FIXED) ─────────────────────────────

  it('max-qty: throws BAD_REQUEST when return qty exceeds sold qty', async () => {
    const caller = saleReturnsRouter.createCaller(makeCtx(db, OWNER_USER))
    // Invoice sold 5 units; returning 6 should be blocked
    await expect(
      caller.create({
        invoiceId,
        returnDate: '2025-01-16',
        reason:     'Too many',
        items:      [{ productId: 1, productName: 'Widget', sku: 'W-001', unit: 'pcs', quantity: 6, unitPrice: 1000 }],
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  // ── byInvoice ─────────────────────────────────────────────────────────────

  it('byInvoice: returns returns grouped with items', async () => {
    const caller = saleReturnsRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.create({
      invoiceId,
      returnDate: '2025-01-16',
      reason:     'Defective',
      items:      [{ productName: 'Widget', sku: 'W-001', unit: 'pcs', quantity: 1, unitPrice: 1000 }],
    })

    const list = await caller.byInvoice({ invoiceId })
    expect(list).toHaveLength(1)
    expect(list[0]!.items).toHaveLength(1)
  })
})
