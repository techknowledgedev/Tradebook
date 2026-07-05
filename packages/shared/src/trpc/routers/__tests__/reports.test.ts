import { describe, it, expect, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { reportsRouter } from '../reports'
import { saleInvoicesRouter } from '../sale-invoices'
import { purchaseInvoicesRouter } from '../purchase-invoices'
import { users, products, expenses as expensesTable, customers, suppliers, settings, saleInvoices } from '../../../schema/tables'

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

  // ── gstr1 / gstr3b ────────────────────────────────────────────────────────

  const MH_GSTIN = '27AAPFU0939F1ZV'   // seller — Maharashtra (27)
  const DL_GSTIN = '07AABCU9603R1ZM'   // buyer  — Delhi (07) → inter-state
  const MH_GSTIN_2 = '27AABCU9603R1ZX' // supplier — Maharashtra → intra-state

  /** Seed seller GSTIN + one registered (DL) and one unregistered customer. */
  async function seedGstParties() {
    await db.insert(settings)
      .values({ id: 1, businessTaxId: MH_GSTIN })
      .onConflictDoUpdate({ target: settings.id, set: { businessTaxId: MH_GSTIN } })
    await db.insert(customers).values([
      { id: 1, name: 'Regd Corp',  taxId: DL_GSTIN },
      { id: 2, name: 'Walk-in Wale', taxId: '' },
    ])
    await db.insert(suppliers).values({ id: 1, name: 'Local Supplier', taxId: MH_GSTIN_2 })
  }

  // sellingPrice 10000 × qty 1 @ 18% → taxable 10000, tax 1800, lineTotal 11800
  const gstSaleItem = { ...saleLineItem, quantity: 1, sellingPrice: 10000, taxRate: 1800 }

  it('gstr1: splits B2B (rate-wise, inter-state) from consolidated B2CS', async () => {
    await seedGstParties()
    const sales = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await sales.create({ invoiceDate: '2025-01-10', customerId: 1, items: [gstSaleItem] })  // B2B, MH→DL
    await sales.create({ invoiceDate: '2025-01-11', customerId: 2, items: [gstSaleItem] })  // B2CS, intra

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.gstr1({ from: '2025-01-01', to: '2025-01-31' })

    expect(result.b2b).toHaveLength(1)
    expect(result.b2b[0]!.gstin).toBe(DL_GSTIN)
    expect(result.b2b[0]!.placeOfSupply).toBe('07')
    expect(result.b2b[0]!.invoiceValue).toBe(11800)
    expect(result.b2b[0]!.rateWise).toEqual([
      { taxRate: 18, taxableValue: 10000, igst: 1800, cgst: 0, sgst: 0 },
    ])

    expect(result.b2cs).toEqual([
      { taxRate: 18, interState: false, taxableValue: 10000, igst: 0, cgst: 900, sgst: 900 },
    ])

    expect(result.summary).toEqual({
      totalInvoices: 2,
      totalTaxable:  20000,
      totalTax:      3600,
      totalValue:    23600,
    })
  })

  it('gstr1: excludes cancelled and draft invoices', async () => {
    await seedGstParties()
    const sales = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await sales.create({ invoiceDate: '2025-01-10', customerId: 1, items: [gstSaleItem] })
    const cancelled = await sales.create({ invoiceDate: '2025-01-11', customerId: 1, items: [gstSaleItem] })
    const draft     = await sales.create({ invoiceDate: '2025-01-12', customerId: 1, items: [gstSaleItem] })
    await db.update(saleInvoices).set({ status: 'cancelled' }).where(eq(saleInvoices.id, cancelled!.id))
    await db.update(saleInvoices).set({ status: 'draft' }).where(eq(saleInvoices.id, draft!.id))

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.gstr1({ from: '2025-01-01', to: '2025-01-31' })
    expect(result.summary.totalInvoices).toBe(1)
    expect(result.b2b).toHaveLength(1)
  })

  it('gstr3b: outward minus ITC, floored at zero per head', async () => {
    await seedGstParties()
    const sales     = saleInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    const purchases = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await sales.create({ invoiceDate: '2025-01-10', customerId: 1, items: [gstSaleItem] })  // inter → IGST 1800
    await sales.create({ invoiceDate: '2025-01-11', customerId: 2, items: [gstSaleItem] })  // intra → CGST 900 / SGST 900
    // Purchase: costPrice 5000 × qty 1 @ 18% → taxable 5000, tax 900 (intra → 450/450)
    await purchases.create({
      invoiceDate: '2025-01-12', supplierId: 1,
      items: [{ ...purchaseLineItem, quantity: 1, costPrice: 5000, taxRate: 1800 }],
    })

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.gstr3b({ from: '2025-01-01', to: '2025-01-31' })

    expect(result.outward).toEqual({ taxableValue: 20000, igst: 1800, cgst: 900, sgst: 900 })
    expect(result.inwardITC).toEqual({ taxableValue: 5000, igst: 0, cgst: 450, sgst: 450 })
    expect(result.netPayable).toEqual({ igst: 1800, cgst: 450, sgst: 450 })
  })

  it('gstr3b: net payable never goes negative when ITC exceeds output tax', async () => {
    await seedGstParties()
    const purchases = purchaseInvoicesRouter.createCaller(makeCtx(db, OWNER_USER))
    await purchases.create({
      invoiceDate: '2025-01-12', supplierId: 1,
      items: [{ ...purchaseLineItem, quantity: 1, costPrice: 5000, taxRate: 1800 }],
    })

    const caller = reportsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.gstr3b({ from: '2025-01-01', to: '2025-01-31' })
    expect(result.outward).toEqual({ taxableValue: 0, igst: 0, cgst: 0, sgst: 0 })
    expect(result.inwardITC.cgst).toBe(450)
    expect(result.netPayable).toEqual({ igst: 0, cgst: 0, sgst: 0 })
  })
})
