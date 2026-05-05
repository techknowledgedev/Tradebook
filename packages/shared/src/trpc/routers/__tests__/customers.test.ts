import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, CASHIER_USER, type TestDB } from '../../../test/db'
import { customersRouter } from '../customers'
import { customers as customersTable } from '../../../schema/tables'
import { eq } from 'drizzle-orm'

describe('customers router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
  })

  // ── create ────────────────────────────────────────────────────────────────

  it('create: inserts customer', async () => {
    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.create({
      name:           'Acme Corp',
      phone:          '123-456-7890',
      address:        '123 Main St',
      openingBalance: 1000,
    })
    expect(result!.id).toBeGreaterThan(0)
    expect(result!.name).toBe('Acme Corp')
    expect(result!.openingBalance).toBe(1000)
    expect(result!.balance).toBe(1000)
  })

  it('create: requires admin role', async () => {
    const caller = customersRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.create({
        name:           'Test Customer',
        phone:          '555-1234',
        address:        '456 Elm St',
        openingBalance: 0,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── list ──────────────────────────────────────────────────────────────────

  it('list: returns paginated customers', async () => {
    await db.insert(customersTable).values([
      { name: 'Customer A', phone: '111', address: 'A St', openingBalance: 0 },
      { name: 'Customer B', phone: '222', address: 'B St', openingBalance: 0 },
    ])

    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10 })
    expect(result.rows).toHaveLength(2)
    expect(result.total).toBe(2)
  })

  it('list: excludes deleted customers', async () => {
    await db.insert(customersTable).values([
      { name: 'Active', phone: '111', address: 'A St', openingBalance: 0 },
      { name: 'Deleted', phone: '222', address: 'B St', openingBalance: 0, deletedAt: new Date().toISOString() },
    ])

    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10 })
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.name).toBe('Active')
  })

  it('list: filters by search term', async () => {
    await db.insert(customersTable).values([
      { name: 'Acme Corp', phone: '111', address: 'A St', openingBalance: 0 },
      { name: 'Globex Inc', phone: '222', address: 'B St', openingBalance: 0 },
    ])

    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10, search: 'Acme' })
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.name).toBe('Acme Corp')
  })

  // ── byId ──────────────────────────────────────────────────────────────────

  it('byId: returns customer by id', async () => {
    const [customer] = await db.insert(customersTable).values({
      name: 'Test Customer', phone: '555', address: 'Main St', openingBalance: 500,
    }).returning()

    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.byId({ id: customer!.id })
    expect(result).not.toBeNull()
    expect(result!.name).toBe('Test Customer')
    expect(result!.openingBalance).toBe(500)
  })

  it('byId: returns null for non-existent id', async () => {
    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.byId({ id: 999 })
    expect(result).toBeNull()
  })

  // ── update ────────────────────────────────────────────────────────────────

  it('update: modifies customer fields', async () => {
    const [customer] = await db.insert(customersTable).values({
      name: 'Old Name', phone: '111', address: 'Old St', openingBalance: 0,
    }).returning()

    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.update({ id: customer!.id, name: 'New Name', phone: '999' })
    expect(result!.name).toBe('New Name')
    expect(result!.phone).toBe('999')
  })

  it('update: adjusts balance by opening-balance delta', async () => {
    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const customer = await caller.create({
      name: 'Balance Delta',
      phone: '333',
      address: 'Delta St',
      openingBalance: 1000,
    })

    await db.update(customersTable).set({ balance: 2500 }).where(eq(customersTable.id, customer!.id))

    const result = await caller.update({ id: customer!.id, openingBalance: 1800 })
    expect(result!.openingBalance).toBe(1800)
    expect(result!.balance).toBe(3300)
  })

  it('update: requires admin role', async () => {
    const [customer] = await db.insert(customersTable).values({
      name: 'Test', phone: '111', address: 'Test St', openingBalance: 0,
    }).returning()

    const caller = customersRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.update({ id: customer!.id, name: 'Updated' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── delete ────────────────────────────────────────────────────────────────

  it('delete: soft deletes customer', async () => {
    const [customer] = await db.insert(customersTable).values({
      name: 'To Delete', phone: '111', address: 'Test St', openingBalance: 0,
    }).returning()

    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.delete({ id: customer!.id })
    expect(result.success).toBe(true)

    // Verify it's soft deleted
    const [deleted] = await db.select().from(customersTable).where(eq(customersTable.id, customer!.id)).limit(1)
    expect(deleted!.deletedAt).not.toBeNull()

    // Verify list doesn't return it
    const listResult = await caller.list({ page: 1, perPage: 10 })
    expect(listResult.rows).toHaveLength(0)
  })

  it('delete: requires admin role', async () => {
    const [customer] = await db.insert(customersTable).values({
      name: 'Test', phone: '111', address: 'Test St', openingBalance: 0,
    }).returning()

    const caller = customersRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.delete({ id: customer!.id }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── BALANCE TRACKING ──────────────────────────────────────────────────────

  it('openingBalance: preserved independently of transactions', async () => {
    const caller = customersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.create({
      name:           'Credit Customer',
      phone:          '555',
      address:        'St',
      openingBalance: 5000,  // Initial credit
    })

    expect(result!.openingBalance).toBe(5000)
    expect(result!.balance).toBe(5000)

    const [customer] = await db.select().from(customersTable).where(eq(customersTable.id, result!.id)).limit(1)
    expect(customer!.openingBalance).toBe(5000)
    expect(customer!.balance).toBe(5000)
  })
})
