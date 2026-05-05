import { describe, it, expect, beforeEach, beforeAll } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, CASHIER_USER, type TestDB } from '../../../test/db'
import { expensesRouter } from '../expenses'
import { expenses as expensesTable, expenseCategories as categoriesTable, users as usersTable } from '../../../schema/tables'
import { eq } from 'drizzle-orm'
import bcrypt from 'bcryptjs'

let ownerHash: string

beforeAll(async () => {
  ownerHash = await bcrypt.hash('password123', 4)
})

describe('expenses router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    // Seed owner user for foreign key constraint
    await db.insert(usersTable).values({
      id:           1,
      username:     'admin',
      passwordHash: ownerHash,
      displayName:  'Administrator',
      role:         'owner',
      isActive:     true,
    })
  })

  // ── categories ────────────────────────────────────────────────────────────

  it('categories.list: returns all categories', async () => {
    await db.insert(categoriesTable).values([
      { name: 'Rent' },
      { name: 'Utilities' },
    ])

    const caller = expensesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.categories.list()
    expect(result).toHaveLength(2)
    expect(result.map(c => c.name)).toContain('Rent')
  })

  it('categories.create: inserts category', async () => {
    const caller = expensesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.categories.create({ name: 'Marketing' })
    expect(result!.id).toBeGreaterThan(0)
    expect(result!.name).toBe('Marketing')
  })

  it('categories.create: requires admin role', async () => {
    const caller = expensesRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.categories.create({ name: 'Supplies' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── create ────────────────────────────────────────────────────────────────

  it('create: inserts expense with createdBy', async () => {
    const [category] = await db.insert(categoriesTable).values({ name: 'Office' }).returning()

    const caller = expensesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.create({
      categoryId:  category!.id,
      amount:      5000,
      description: 'Office supplies',
      paidAt:      '2025-01-15',
    })
    expect(result!.id).toBeGreaterThan(0)
    expect(result!.amount).toBe(5000)
    expect(result!.createdBy).toBe(OWNER_USER.id)
  })

  it('create: requires authentication', async () => {
    const caller = expensesRouter.createCaller(makeCtx(db, null))
    await expect(
      caller.create({
        categoryId:  1,
        amount:      1000,
        description: 'Test',
        paidAt:      '2025-01-01',
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  // ── list ──────────────────────────────────────────────────────────────────

  it('list: returns paginated expenses', async () => {
    const [category] = await db.insert(categoriesTable).values({ name: 'General' }).returning()

    await db.insert(expensesTable).values([
      { categoryId: category!.id, amount: 1000, description: 'A', paidAt: '2025-01-10', createdBy: 1 },
      { categoryId: category!.id, amount: 2000, description: 'B', paidAt: '2025-01-15', createdBy: 1 },
    ])

    const caller = expensesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10 })
    expect(result.rows).toHaveLength(2)
    expect(result.total).toBe(2)
  })

  it('list: filters by date range (from)', async () => {
    const [category] = await db.insert(categoriesTable).values({ name: 'General' }).returning()

    await db.insert(expensesTable).values([
      { categoryId: category!.id, amount: 1000, description: 'Older', paidAt: '2025-01-01', createdBy: 1 },
      { categoryId: category!.id, amount: 2000, description: 'Newer', paidAt: '2025-01-15', createdBy: 1 },
    ])

    const caller = expensesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10, from: '2025-01-10' })
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.description).toBe('Newer')
  })

  it('list: filters by date range (to)', async () => {
    const [category] = await db.insert(categoriesTable).values({ name: 'General' }).returning()

    await db.insert(expensesTable).values([
      { categoryId: category!.id, amount: 1000, description: 'Older', paidAt: '2025-01-05', createdBy: 1 },
      { categoryId: category!.id, amount: 2000, description: 'Newer', paidAt: '2025-01-20', createdBy: 1 },
    ])

    const caller = expensesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10, to: '2025-01-10' })
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]!.description).toBe('Older')
  })

  it('list: ordered by paidAt desc', async () => {
    const [category] = await db.insert(categoriesTable).values({ name: 'General' }).returning()

    await db.insert(expensesTable).values([
      { categoryId: category!.id, amount: 1000, description: 'First', paidAt: '2025-01-10', createdBy: 1 },
      { categoryId: category!.id, amount: 2000, description: 'Second', paidAt: '2025-01-20', createdBy: 1 },
    ])

    const caller = expensesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list({ page: 1, perPage: 10 })
    expect(result.rows[0]!.description).toBe('Second')  // Most recent first
    expect(result.rows[1]!.description).toBe('First')
  })

  // ── delete ────────────────────────────────────────────────────────────────

  it('delete: hard deletes expense', async () => {
    const [category] = await db.insert(categoriesTable).values({ name: 'General' }).returning()
    const [expense] = await db.insert(expensesTable).values({
      categoryId: category!.id, amount: 1000, description: 'To delete', paidAt: '2025-01-01', createdBy: 1,
    }).returning()

    const caller = expensesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.delete({ id: expense!.id })
    expect(result.success).toBe(true)

    // Verify it's gone
    const [deleted] = await db.select().from(expensesTable).where(eq(expensesTable.id, expense!.id)).limit(1)
    expect(deleted).toBeUndefined()
  })

  it('delete: requires admin role', async () => {
    const [category] = await db.insert(categoriesTable).values({ name: 'General' }).returning()
    const [expense] = await db.insert(expensesTable).values({
      categoryId: category!.id, amount: 1000, description: 'Test', paidAt: '2025-01-01', createdBy: 1,
    }).returning()

    const caller = expensesRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.delete({ id: expense!.id }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
