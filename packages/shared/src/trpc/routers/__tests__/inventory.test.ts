import { describe, it, expect, beforeEach, beforeAll } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { inventoryRouter } from '../inventory'
import { products as productsTable, inventoryTransactions as txTable, users as usersTable } from '../../../schema/tables'
import bcrypt from 'bcryptjs'

let ownerHash: string

beforeAll(async () => {
  ownerHash = await bcrypt.hash('password123', 4)
})

describe('inventory router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    // Seed owner user for foreign key constraints on createdBy
    await db.insert(usersTable).values({
      id:           1,
      username:     'admin',
      passwordHash: ownerHash,
      displayName:  'Administrator',
      role:         'owner',
      isActive:     true,
    })
  })

  // ── transactions ──────────────────────────────────────────────────────────

  it('transactions: returns paginated inventory transactions', async () => {
    const [product] = await db.insert(productsTable).values({
      name: 'Test Product', sku: 'TEST001', quantity: 10, costPrice: 100, sellingPrice: 200,
    }).returning()

    await db.insert(txTable).values([
      { productId: product!.id, type: 'in', quantity: 5, balanceAfter: 15, unitCost: 100, referenceType: 'purchase_invoice', referenceId: 1, createdBy: 1 },
      { productId: product!.id, type: 'out', quantity: -3, balanceAfter: 12, unitCost: 100, referenceType: 'sale_invoice', referenceId: 1, createdBy: 1 },
    ])

    const caller = inventoryRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.transactions({ page: 1, perPage: 10 })
    expect(result.rows).toHaveLength(2)
    expect(result.total).toBe(2)
  })

  it('transactions: filters by productId', async () => {
    const [product1] = await db.insert(productsTable).values({
      name: 'Product A', sku: 'A001', quantity: 10, costPrice: 100, sellingPrice: 200,
    }).returning()
    
    const [product2] = await db.insert(productsTable).values({
      name: 'Product B', sku: 'B001', quantity: 5, costPrice: 50, sellingPrice: 100,
    }).returning()

    await db.insert(txTable).values([
      { productId: product1!.id, type: 'in', quantity: 10, balanceAfter: 10, unitCost: 100, referenceType: 'purchase_invoice', referenceId: 1, createdBy: 1 },
      { productId: product2!.id, type: 'in', quantity: 5, balanceAfter: 5, unitCost: 50, referenceType: 'purchase_invoice', referenceId: 2, createdBy: 1 },
    ])

    const caller = inventoryRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.transactions({ page: 1, perPage: 10, productId: product1!.id })
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.productId).toBe(product1!.id)
  })

  it('transactions: ordered by createdAt desc', async () => {
    const [product] = await db.insert(productsTable).values({
      name: 'Product', sku: 'TEST', quantity: 10, costPrice: 100, sellingPrice: 200,
    }).returning()

    // Insert in order, expect reverse order in response
    const [tx1] = await db.insert(txTable).values({
      productId: product!.id, type: 'in', quantity: 5, balanceAfter: 5, unitCost: 100, referenceType: 'FIRST', referenceId: 1, createdBy: 1,
      createdAt: '2025-01-01T10:00:00Z',
    }).returning()
    
    const [tx2] = await db.insert(txTable).values({
      productId: product!.id, type: 'out', quantity: -2, balanceAfter: 3, unitCost: 100, referenceType: 'SECOND', referenceId: 2, createdBy: 1,
      createdAt: '2025-01-02T10:00:00Z',
    }).returning()

    const caller = inventoryRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.transactions({ page: 1, perPage: 10 })
    expect(result.rows[0]!.referenceType).toBe('SECOND')  // Most recent first
    expect(result.rows[1]!.referenceType).toBe('FIRST')
  })

  // ── lowStock ──────────────────────────────────────────────────────────────

  it('lowStock: returns products where quantity <= minStock', async () => {
    await db.insert(productsTable).values([
      { name: 'Low Stock A', sku: 'LOW001', quantity: 2, minStock: 5, costPrice: 100, sellingPrice: 200 },
      { name: 'Low Stock B', sku: 'LOW002', quantity: 1, minStock: 3, costPrice: 100, sellingPrice: 200 },
      { name: 'High Stock', sku: 'HIGH001', quantity: 100, minStock: 5, costPrice: 100, sellingPrice: 200 },
    ])

    const caller = inventoryRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.lowStock()
    expect(result).toHaveLength(2)
    expect(result.map(p => p.sku)).toContain('LOW001')
    expect(result.map(p => p.sku)).toContain('LOW002')
    expect(result.map(p => p.sku)).not.toContain('HIGH001')
  })

  it('lowStock: excludes deleted products', async () => {
    await db.insert(productsTable).values([
      { name: 'Active Low', sku: 'ACTIVE', quantity: 1, minStock: 5, costPrice: 100, sellingPrice: 200 },
      { name: 'Deleted Low', sku: 'DELETED', quantity: 1, minStock: 5, costPrice: 100, sellingPrice: 200, deletedAt: new Date().toISOString() },
    ])

    const caller = inventoryRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.lowStock()
    expect(result).toHaveLength(1)
    expect(result[0]!.sku).toBe('ACTIVE')
  })

  it('lowStock: excludes inactive products', async () => {
    await db.insert(productsTable).values([
      { name: 'Active Low', sku: 'ACTIVE', quantity: 1, minStock: 5, costPrice: 100, sellingPrice: 200, isActive: true },
      { name: 'Inactive Low', sku: 'INACTIVE', quantity: 1, minStock: 5, costPrice: 100, sellingPrice: 200, isActive: false },
    ])

    const caller = inventoryRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.lowStock()
    expect(result).toHaveLength(1)
    expect(result[0]!.sku).toBe('ACTIVE')
  })

  it('lowStock: ordered by quantity asc', async () => {
    await db.insert(productsTable).values([
      { name: 'Medium', sku: 'MED', quantity: 2, minStock: 10, costPrice: 100, sellingPrice: 200 },
      { name: 'Lowest', sku: 'LOW', quantity: 0, minStock: 5, costPrice: 100, sellingPrice: 200 },
      { name: 'Higher', sku: 'HIGH', quantity: 4, minStock: 10, costPrice: 100, sellingPrice: 200 },
    ])

    const caller = inventoryRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.lowStock()
    expect(result[0]!.sku).toBe('LOW')   // 0 units
    expect(result[1]!.sku).toBe('MED')   // 2 units
    expect(result[2]!.sku).toBe('HIGH')  // 4 units
  })
})
