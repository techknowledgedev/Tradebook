import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, CASHIER_USER, type TestDB } from '../../../test/db'
import { suppliersRouter } from '../suppliers'
import { suppliers as suppliersTable } from '../../../schema/tables'
import { eq } from 'drizzle-orm'

describe('suppliers router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
  })

  // ── create ────────────────────────────────────────────────────────────────

  it('create: inserts supplier', async () => {
    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.create({
      name:           'Wholesale Co',
      phone:          '123-456-7890',
      address:        '789 Industrial Blvd',
      openingBalance: 2000,
    })
    expect(result!.id).toBeGreaterThan(0)
    expect(result!.name).toBe('Wholesale Co')
    expect(result!.openingBalance).toBe(2000)
    expect(result!.balance).toBe(2000)
  })

  it('create: requires admin role', async () => {
    const caller = suppliersRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.create({
        name:           'Test Supplier',
        phone:          '555-1234',
        address:        '456 Elm St',
        openingBalance: 0,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── list ──────────────────────────────────────────────────────────────────

  it('list: returns paginated suppliers', async () => {
    await db.insert(suppliersTable).values([
      { name: 'Supplier A', phone: '111', address: 'A St', openingBalance: 0 },
      { name: 'Supplier B', phone: '222', address: 'B St', openingBalance: 0 },
    ])

    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10 })
    expect(result.rows).toHaveLength(2)
    expect(result.total).toBe(2)
  })

  it('list: excludes deleted suppliers', async () => {
    await db.insert(suppliersTable).values([
      { name: 'Active', phone: '111', address: 'A St', openingBalance: 0 },
      { name: 'Deleted', phone: '222', address: 'B St', openingBalance: 0, deletedAt: new Date().toISOString() },
    ])

    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10 })
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.name).toBe('Active')
  })

  it('list: filters by search term', async () => {
    await db.insert(suppliersTable).values([
      { name: 'Acme Wholesale', phone: '111', address: 'A St', openingBalance: 0 },
      { name: 'Globex Distributors', phone: '222', address: 'B St', openingBalance: 0 },
    ])

    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10, search: 'Acme' })
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.name).toBe('Acme Wholesale')
  })

  // ── byId ──────────────────────────────────────────────────────────────────

  it('byId: returns supplier by id', async () => {
    const [supplier] = await db.insert(suppliersTable).values({
      name: 'Test Supplier', phone: '555', address: 'Main St', openingBalance: 1500,
    }).returning()

    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.byId({ id: supplier!.id })
    expect(result).not.toBeNull()
    expect(result!.name).toBe('Test Supplier')
    expect(result!.openingBalance).toBe(1500)
  })

  it('byId: returns null for non-existent id', async () => {
    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.byId({ id: 999 })
    expect(result).toBeNull()
  })

  // ── update ────────────────────────────────────────────────────────────────

  it('update: modifies supplier fields', async () => {
    const [supplier] = await db.insert(suppliersTable).values({
      name: 'Old Name', phone: '111', address: 'Old St', openingBalance: 0,
    }).returning()

    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.update({ id: supplier!.id, name: 'New Name', phone: '999' })
    expect(result!.name).toBe('New Name')
    expect(result!.phone).toBe('999')
  })

  it('update: adjusts balance by opening-balance delta', async () => {
    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const supplier = await caller.create({
      name: 'Balance Delta',
      phone: '333',
      address: 'Delta St',
      openingBalance: 1000,
    })

    await db.update(suppliersTable).set({ balance: 2500 }).where(eq(suppliersTable.id, supplier!.id))

    const result = await caller.update({ id: supplier!.id, openingBalance: 1800 })
    expect(result!.openingBalance).toBe(1800)
    expect(result!.balance).toBe(3300)
  })

  it('update: requires admin role', async () => {
    const [supplier] = await db.insert(suppliersTable).values({
      name: 'Test', phone: '111', address: 'Test St', openingBalance: 0,
    }).returning()

    const caller = suppliersRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.update({ id: supplier!.id, name: 'Updated' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── delete ────────────────────────────────────────────────────────────────

  it('delete: soft deletes supplier', async () => {
    const [supplier] = await db.insert(suppliersTable).values({
      name: 'To Delete', phone: '111', address: 'Test St', openingBalance: 0,
    }).returning()

    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.delete({ id: supplier!.id })
    expect(result.success).toBe(true)

    // Verify it's soft deleted
    const [deleted] = await db.select().from(suppliersTable).where(eq(suppliersTable.id, supplier!.id)).limit(1)
    expect(deleted!.deletedAt).not.toBeNull()

    // Verify list doesn't return it
    const listResult = await caller.list({ page: 1, perPage: 10 })
    expect(listResult.rows).toHaveLength(0)
  })

  it('delete: requires admin role', async () => {
    const [supplier] = await db.insert(suppliersTable).values({
      name: 'Test', phone: '111', address: 'Test St', openingBalance: 0,
    }).returning()

    const caller = suppliersRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.delete({ id: supplier!.id }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── BALANCE TRACKING ──────────────────────────────────────────────────────

  it('openingBalance: preserved independently of transactions', async () => {
    const caller = suppliersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.create({
      name:           'Credit Supplier',
      phone:          '555',
      address:        'St',
      openingBalance: 3000,  // Initial payable
    })

    expect(result!.openingBalance).toBe(3000)
    expect(result!.balance).toBe(3000)

    const [supplier] = await db.select().from(suppliersTable).where(eq(suppliersTable.id, result!.id)).limit(1)
    expect(supplier!.openingBalance).toBe(3000)
    expect(supplier!.balance).toBe(3000)
  })
})
