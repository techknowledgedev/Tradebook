import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, CASHIER_USER, type TestDB } from '../../../test/db'
import { productsRouter } from '../products'
import { branches, products, productStocks, users } from '../../../schema/tables'

describe('products router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    // Seed the owner user (needed for createdBy FK)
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

  it('create: inserts product and returns row', async () => {
    const caller = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    const product = await caller.create({
      sku:          'SKU-001',
      name:         'Test Widget',
      costPrice:    1000,
      sellingPrice: 1500,
    })
    expect(product!.id).toBeGreaterThan(0)
    expect(product!.sku).toBe('SKU-001')
    expect(product!.sellingPrice).toBe(1500)
  })

  it('create: requires admin role', async () => {
    const caller = productsRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.create({ sku: 'SKU-X', name: 'Fail', costPrice: 0, sellingPrice: 0 }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('create: strips empty barcode to undefined', async () => {
    const caller = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    const product = await caller.create({
      sku:          'SKU-002',
      name:         'No Barcode',
      costPrice:    0,
      sellingPrice: 0,
      barcode:      '   ',
    })
    expect(product!.barcode).toBeNull()
  })

  // ── list ──────────────────────────────────────────────────────────────────

  it('list: returns empty on fresh db', async () => {
    const caller = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({})
    expect(result.rows).toHaveLength(0)
    expect(result.total).toBe(0)
  })

  it('list: returns created products', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    await admin.create({ sku: 'A', name: 'Alpha', costPrice: 100, sellingPrice: 200 })
    await admin.create({ sku: 'B', name: 'Beta',  costPrice: 300, sellingPrice: 400 })

    const result = await admin.list({})
    expect(result.total).toBe(2)
    expect(result.rows).toHaveLength(2)
  })

  it('list: search filters by name', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    await admin.create({ sku: 'A', name: 'Apple',  costPrice: 0, sellingPrice: 0 })
    await admin.create({ sku: 'B', name: 'Banana', costPrice: 0, sellingPrice: 0 })

    const result = await admin.list({ search: 'apple' })
    expect(result.total).toBe(1)
    expect(result.rows[0]!.name).toBe('Apple')
  })

  it('list: soft-deleted products are excluded', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    const p = await admin.create({ sku: 'DEL', name: 'Gone', costPrice: 0, sellingPrice: 0 })
    await admin.delete({ id: p!.id })

    const result = await admin.list({})
    expect(result.total).toBe(0)
  })

  it('list: branch user sees branch stock quantity from product_stocks', async () => {
    await db.insert(branches).values([{ id: 1, name: 'North' }, { id: 2, name: 'South', isDefault: false }])
    await db.insert(products).values({
      id: 1,
      sku: 'GLOBAL-WIDGET',
      name: 'Widget',
      costPrice: 100,
      sellingPrice: 200,
      quantity: 10,
      branchId: 1,
    })
    await db.insert(productStocks).values([
      { productId: 1, branchId: 1, quantity: 10 },
      { productId: 1, branchId: 2, quantity: 4, reservedQty: 1 },
    ])

    const caller = productsRouter.createCaller(makeCtx(db, { ...OWNER_USER, role: 'admin', branchId: 2 }))
    const result = await caller.list({})

    expect(result.total).toBe(1)
    expect(result.rows[0]!.id).toBe(1)
    expect(result.rows[0]!.branchId).toBe(2)
    expect(result.rows[0]!.quantity).toBe(4)
    expect(result.rows[0]!.reservedQty).toBe(1)
  })

  // ── byId ─────────────────────────────────────────────────────────────────

  it('byId: returns product', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    const p = await admin.create({ sku: 'X1', name: 'Widget', costPrice: 500, sellingPrice: 900 })
    const found = await admin.byId({ id: p!.id })
    expect(found?.name).toBe('Widget')
  })

  it('byId: returns null for missing id', async () => {
    const caller = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    expect(await caller.byId({ id: 9999 })).toBeNull()
  })

  // ── update ────────────────────────────────────────────────────────────────

  it('update: modifies product fields', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    const p = await admin.create({ sku: 'UP1', name: 'Old Name', costPrice: 0, sellingPrice: 0 })
    const updated = await admin.update({ id: p!.id, name: 'New Name', sellingPrice: 999 })
    expect(updated!.name).toBe('New Name')
    expect(updated!.sellingPrice).toBe(999)
  })

  // ── delete (soft) ─────────────────────────────────────────────────────────

  it('delete: soft-deletes product (sets deletedAt)', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    const p = await admin.create({ sku: 'DEL2', name: 'ToDelete', costPrice: 0, sellingPrice: 0 })
    const result = await admin.delete({ id: p!.id })
    expect(result.success).toBe(true)
    const found = await admin.byId({ id: p!.id })
    expect(found?.deletedAt).not.toBeNull()
  })

  // ── adjust ────────────────────────────────────────────────────────────────

  it('adjust: adds stock with adjustment_in', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    const p = await admin.create({ sku: 'ADJ', name: 'AdjProd', costPrice: 0, sellingPrice: 0, quantity: 10 })
    const result = await admin.adjust({ productId: p!.id, type: 'adjustment_in', quantity: 5 })
    expect(result.quantity).toBe(15)
  })

  it('adjust: subtracts stock with adjustment_out', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    const p = await admin.create({ sku: 'ADJ2', name: 'AdjProd2', costPrice: 0, sellingPrice: 0, quantity: 20 })
    const result = await admin.adjust({ productId: p!.id, type: 'adjustment_out', quantity: 7 })
    expect(result.quantity).toBe(13)
  })

  // ── nextSku ───────────────────────────────────────────────────────────────

  it('nextSku: returns SKU-001 on empty db', async () => {
    const caller = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    expect(await caller.nextSku({ prefix: 'SKU' })).toBe('SKU-001')
  })

  it('nextSku: increments from existing SKU', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    await admin.create({ sku: 'SKU-003', name: 'Existing', costPrice: 0, sellingPrice: 0 })
    expect(await admin.nextSku({ prefix: 'SKU' })).toBe('SKU-004')
  })

  // ── bulkImport ────────────────────────────────────────────────────────────

  it('bulkImport: creates new products, skips duplicates', async () => {
    const admin = productsRouter.createCaller(makeCtx(db, OWNER_USER))
    await admin.create({ sku: 'EXIST', name: 'Existing', costPrice: 0, sellingPrice: 0 })

    const result = await admin.bulkImport([
      { sku: 'EXIST', name: 'Existing',  costPrice: 0, sellingPrice: 0 }, // duplicate
      { sku: 'NEW-1', name: 'New One',   costPrice: 0, sellingPrice: 0 },
      { sku: 'NEW-2', name: 'New Two',   costPrice: 0, sellingPrice: 0 },
    ])
    expect(result.created).toBe(2)
    expect(result.skipped).toBe(1)
    expect(result.total).toBe(3)
  })
})
