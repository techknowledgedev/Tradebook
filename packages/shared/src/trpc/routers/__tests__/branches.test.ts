import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, CASHIER_USER, type TestDB } from '../../../test/db'
import { branchesRouter } from '../branches'
import { branches as branchesTable } from '../../../schema/tables'
import { eq } from 'drizzle-orm'

describe('branches router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
  })

  // ── create ────────────────────────────────────────────────────────────────

  it('create: inserts branch', async () => {
    const caller = branchesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.create({
      name:      'Main Branch',
      address:   '123 Main St',
      phone:     '555-1234',
      isDefault: true,
      isActive:  true,
    })
    expect(result!.id).toBeGreaterThan(0)
    expect(result!.name).toBe('Main Branch')
    expect(result!.isDefault).toBe(true)
  })

  it('create: setting isDefault clears other defaults', async () => {
    await db.insert(branchesTable).values({
      name: 'Old Default', address: '', phone: '', isDefault: true, isActive: true,
    })

    const caller = branchesRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.create({ name: 'New Default', address: '', phone: '', isDefault: true, isActive: true })

    const all = await db.select().from(branchesTable)
    const defaults = all.filter(b => b.isDefault)
    expect(defaults).toHaveLength(1)
    expect(defaults[0]!.name).toBe('New Default')
  })

  it('create: requires admin role', async () => {
    const caller = branchesRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.create({ name: 'Test', address: '', phone: '', isDefault: false, isActive: true }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── list ──────────────────────────────────────────────────────────────────

  it('list: returns all branches ordered by default first, then name', async () => {
    await db.insert(branchesTable).values([
      { name: 'Branch B', address: '', phone: '', isDefault: false, isActive: true },
      { name: 'Default Branch', address: '', phone: '', isDefault: true, isActive: true },
      { name: 'Branch A', address: '', phone: '', isDefault: false, isActive: true },
    ])

    const caller = branchesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list()
    expect(result).toHaveLength(3)
    expect(result[0]!.isDefault).toBe(true)  // Default branch first
  })

  // ── byId ──────────────────────────────────────────────────────────────────

  it('byId: returns branch or null', async () => {
    const [branch] = await db.insert(branchesTable).values({
      name: 'Test Branch', address: '', phone: '', isDefault: false, isActive: true,
    }).returning()

    const caller = branchesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.byId({ id: branch!.id })
    expect(result).not.toBeNull()
    expect(result!.name).toBe('Test Branch')

    const notFound = await caller.byId({ id: 999 })
    expect(notFound).toBeNull()
  })

  // ── update ────────────────────────────────────────────────────────────────

  it('update: modifies branch fields', async () => {
    const [branch] = await db.insert(branchesTable).values({
      name: 'Old Name', address: '', phone: '', isDefault: false, isActive: true,
    }).returning()

    const caller = branchesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.update({ id: branch!.id, name: 'New Name', address: '456 St', phone: '', isDefault: false, isActive: true })
    expect(result!.name).toBe('New Name')
    expect(result!.address).toBe('456 St')
  })

  it('update: setting isDefault clears other defaults', async () => {
    const [branch1] = await db.insert(branchesTable).values({
      name: 'Branch 1', address: '', phone: '', isDefault: true, isActive: true,
    }).returning()

    const [branch2] = await db.insert(branchesTable).values({
      name: 'Branch 2', address: '', phone: '', isDefault: false, isActive: true,
    }).returning()

    const caller = branchesRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.update({ id: branch2!.id, name: 'Branch 2', address: '', phone: '', isDefault: true, isActive: true })

    const [updated1] = await db.select().from(branchesTable).where(eq(branchesTable.id, branch1!.id)).limit(1)
    expect(updated1!.isDefault).toBe(false)
  })

  // ── delete ────────────────────────────────────────────────────────────────

  it('delete: hard deletes non-default branch', async () => {
    const [branch] = await db.insert(branchesTable).values({
      name: 'To Delete', address: '', phone: '', isDefault: false, isActive: true,
    }).returning()

    const caller = branchesRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.delete({ id: branch!.id })
    expect(result.success).toBe(true)

    const [deleted] = await db.select().from(branchesTable).where(eq(branchesTable.id, branch!.id)).limit(1)
    expect(deleted).toBeUndefined()
  })

  it('delete: prevents deleting default branch', async () => {
    const [branch] = await db.insert(branchesTable).values({
      name: 'Default', address: '', phone: '', isDefault: true, isActive: true,
    }).returning()

    const caller = branchesRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(
      caller.delete({ id: branch!.id }),
    ).rejects.toThrow('Cannot delete the default branch')
  })

  // ── setDefault ────────────────────────────────────────────────────────────

  it('setDefault: changes default branch', async () => {
    const [branch1] = await db.insert(branchesTable).values({
      name: 'Branch 1', address: '', phone: '', isDefault: true, isActive: true,
    }).returning()

    const [branch2] = await db.insert(branchesTable).values({
      name: 'Branch 2', address: '', phone: '', isDefault: false, isActive: true,
    }).returning()

    const caller = branchesRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.setDefault({ id: branch2!.id })

    const all = await db.select().from(branchesTable)
    const defaults = all.filter(b => b.isDefault)
    expect(defaults).toHaveLength(1)
    expect(defaults[0]!.id).toBe(branch2!.id)
  })
})
