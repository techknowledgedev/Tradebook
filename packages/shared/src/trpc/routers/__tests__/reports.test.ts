import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { reportsRouter } from '../reports'
import { saleInvoicesRouter } from '../sale-invoices'
import { purchaseInvoicesRouter } from '../purchase-invoices'
import { users, products, expenses as expensesTable } from '../../../schema/tables'

const saleLineItem = {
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

describe('reports router', () => {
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

  // ── dashboard ─────────────────────────────────────────────────────────────

  it('dashboard: returns zero KPIs on fresh db', async () => {
    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.dashboard({ from: '2025-01-01', to: '2025-01-31' })
    expect(result.totalRevenue).toBe(0)
    expect(result.totalPurchases).toBe(0)
    expect(result.grossProfit).toBe(0)
  })

  it('dashboard: totalRevenue = sum of sale invoice totals', async () => {
    const sales = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await sales.create({ invoiceDate: '2025-01-15', items: [saleLineItem] })        // 2000
    await sales.create({ invoiceDate: '2025-01-16', items: [saleLineItem] })        // 2000

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.dashboard({ from: '2025-01-01', to: '2025-01-31' })
    expect(result.totalRevenue).toBe(4000)
    expect(result.invoiceCount).toBe(2)
  })

  it('dashboard: totalPurchases = sum of purchase invoice totals', async () => {
    const purchases = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await purchases.create({ invoiceDate: '2025-01-15', items: [purchaseLineItem] })  // 5000

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.dashboard({ from: '2025-01-01', to: '2025-01-31' })
    expect(result.totalPurchases).toBe(5000)
  })

  it('dashboard: grossProfit = revenue − COGS (Bug #4 FIXED)', async () => {
    // Insert product with costPrice=500
    await db.insert(products).values({
      id:           1,
      sku:          'W-001',
      name:         'Widget',
      costPrice:    500,
      sellingPrice: 1000,
      createdBy:    1,
    })
    
    const sales = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const purchases = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    
    // Sold 2 units × 1000 = 2000 revenue
    // Product cost price = 500
    // COGS = 2 × 500 = 1000
    // Expected grossProfit = 2000 - 1000 = 1000
    await sales.create({ invoiceDate: '2025-01-15', items: [{ ...saleLineItem, productId: 1 }] })
    
    // Purchases in same period (should NOT affect grossProfit calculation)
    await purchases.create({ invoiceDate: '2025-01-15', items: [purchaseLineItem] })

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.dashboard({ from: '2025-01-01', to: '2025-01-31' })
    expect(result.grossProfit).toBe(1000)  // 2000 revenue - 1000 COGS = 1000
    expect(result.totalPurchases).toBe(5000)  // Still tracked separately
  })

  it('dashboard: netProfit = grossProfit − expenses', async () => {
    // Insert product with costPrice=500
    await db.insert(products).values({
      id:           1,
      sku:          'W-001',
      name:         'Widget',
      costPrice:    500,
      sellingPrice: 1000,
      createdBy:    1,
    })
    
    const sales = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    
    // revenue = 2000, COGS = 2 × 500 = 1000, grossProfit = 1000
    await sales.create({ invoiceDate: '2025-01-15', items: [{ ...saleLineItem, productId: 1 }] })
    
    await db.insert(expensesTable).values({
      amount:      300,
      description: 'Office rent',
      paidAt:      '2025-01-10',
      createdBy:   1,
    })

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.dashboard({ from: '2025-01-01', to: '2025-01-31' })
    expect(result.grossProfit).toBe(1000)  // 2000 - 1000 COGS
    expect(result.netProfit).toBe(700)     // 1000 - 300 expenses
  })

  it('dashboard: excludes deleted invoices', async () => {
    const sales = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const inv1 = await sales.create({ invoiceDate: '2025-01-15', items: [saleLineItem] })
    await sales.create({ invoiceDate: '2025-01-16', items: [saleLineItem] })
    await sales.delete({ id: inv1!.id })

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.dashboard({ from: '2025-01-01', to: '2025-01-31' })
    expect(result.totalRevenue).toBe(2000)  // only inv2
  })

  // ── topProducts ───────────────────────────────────────────────────────────

  it('topProducts: returns products sorted by revenue desc', async () => {
    await db.insert(products).values([
      { id: 1, sku: 'A', name: 'Alpha', costPrice: 100, sellingPrice: 500, createdBy: 1 },
      { id: 2, sku: 'B', name: 'Beta',  costPrice: 100, sellingPrice: 300, createdBy: 1 },
    ])

    const sales = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await sales.create({ invoiceDate: '2025-01-15', items: [
      { productId: 1, productName: 'Alpha', sku: 'A', unit: 'pcs', quantity: 5, sellingPrice: 500, discountAmount: 0, taxRate: 0, sortOrder: 0 },  // 2500
    ]})
    await sales.create({ invoiceDate: '2025-01-16', items: [
      { productId: 2, productName: 'Beta', sku: 'B', unit: 'pcs', quantity: 3, sellingPrice: 300, discountAmount: 0, taxRate: 0, sortOrder: 0 },  // 900
    ]})

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.topProducts({ from: '2025-01-01', to: '2025-01-31' })
    expect(result).toHaveLength(2)
    expect(result[0]!.sku).toBe('A')  // highest revenue first
    expect(result[0]!.totalRevenue).toBe(2500)
    expect(result[1]!.sku).toBe('B')
  })

  // ── salesTrend ────────────────────────────────────────────────────────────

  it('salesTrend: groups sales by date', async () => {
    const sales = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await sales.create({ invoiceDate: '2025-01-15', items: [saleLineItem] })
    await sales.create({ invoiceDate: '2025-01-15', items: [saleLineItem] })  // same day
    await sales.create({ invoiceDate: '2025-01-16', items: [saleLineItem] })  // different day

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.salesTrend({ from: '2025-01-01', to: '2025-01-31' })
    expect(result).toHaveLength(2)  // 2 distinct days
    expect(result[0]!.date).toBe('2025-01-15')
    expect(result[0]!.count).toBe(2)
    expect(result[0]!.revenue).toBe(4000)
  })
})
