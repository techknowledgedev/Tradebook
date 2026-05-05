import bcrypt from 'bcryptjs'
import { describe, it, expect, beforeEach, beforeAll } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, CASHIER_USER, type TestDB } from '../../../test/db'
import { usersRouter } from '../users'
import { users as usersTable } from '../../../schema/tables'
import { eq } from 'drizzle-orm'

let ownerHash: string

beforeAll(async () => {
  ownerHash = await bcrypt.hash('password123', 4)
})

describe('users router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(usersTable).values({
      id:           1,
      username:     'admin',
      passwordHash: ownerHash,
      displayName:  'Administrator',
      role:         'owner',
      isActive:     true,
    })
  })

  // ── list ──────────────────────────────────────────────────────────────────

  it('list: returns all users without passwordHash', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list()
    expect(result).toHaveLength(1)
    expect(result[0]!.username).toBe('admin')
    expect(result[0]).not.toHaveProperty('passwordHash')
  })

  it('list: requires admin role', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(caller.list()).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── create ────────────────────────────────────────────────────────────────

  it('create: inserts user with hashed password', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.create({
      username:    'cashier1',
      password:    'password456',
      displayName: 'Cashier One',
      role:        'cashier',
    })
    expect(result!.id).toBeGreaterThan(0)
    expect(result!.username).toBe('cashier1')
    expect(result).not.toHaveProperty('passwordHash')

    // Verify password was hashed in DB
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, result!.id)).limit(1)
    expect(user!.passwordHash).not.toBe('password456')
    expect(user!.passwordHash).toMatch(/^\$2[aby]\$/)  // bcrypt format
  })

  it('create: throws CONFLICT on duplicate username', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(
      caller.create({
        username:    'admin',  // already exists
        password:    'newpass12345',
        displayName: 'Duplicate',
        role:        'cashier',
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('create: requires admin role', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.create({
        username:    'cashier2',
        password:    'password',
        displayName: 'Cashier Two',
        role:        'cashier',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── update ────────────────────────────────────────────────────────────────

  it('update: modifies user fields', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.update({ id: 1, displayName: 'Super Admin' })
    expect(result!.displayName).toBe('Super Admin')
  })

  // ── resetPassword ─────────────────────────────────────────────────────────

  it('resetPassword: updates password hash', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.resetPassword({ id: 1, newPassword: 'newpass123' })
    expect(result.success).toBe(true)

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, 1)).limit(1)
    const valid = await bcrypt.compare('newpass123', user!.passwordHash)
    expect(valid).toBe(true)
  })

  // ── toggleActive ──────────────────────────────────────────────────────────

  it('toggleActive: changes isActive status', async () => {
    await db.insert(usersTable).values({
      id:           2,
      username:     'user2',
      passwordHash: ownerHash,
      displayName:  'User Two',
      role:         'cashier',
      isActive:     true,
    })

    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    await caller.toggleActive({ id: 2 })

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, 2)).limit(1)
    expect(user!.isActive).toBe(false)
  })

  it('toggleActive: cannot deactivate yourself', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(
      caller.toggleActive({ id: 1 }),  // OWNER_USER.id = 1
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' })
  })

  // ── SECURITY AUDIT ────────────────────────────────────────────────────────

  it('SECURITY: passwordHash never returned in list', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list()
    result.forEach(u => {
      expect(u).not.toHaveProperty('passwordHash')
    })
  })

  it('SECURITY: passwordHash never returned in create', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.create({
      username:    'test',
      password:    'password',
      displayName: 'Test User',
      role:        'cashier',
    })
    expect(result).not.toHaveProperty('passwordHash')
  })

  it('SECURITY: passwordHash never returned in update', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.update({ id: 1, displayName: 'Updated' })
    expect(result).not.toHaveProperty('passwordHash')
  })
})
