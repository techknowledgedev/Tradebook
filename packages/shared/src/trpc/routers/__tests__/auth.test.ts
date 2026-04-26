import bcrypt from 'bcryptjs'
import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { authRouter } from '../auth'
import { users } from '../../../schema/tables'

let hashedPw: string

beforeAll(async () => {
  hashedPw = await bcrypt.hash('password123', 4)
})

describe('auth router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
    await db.insert(users).values({
      id:           1,
      username:     'admin',
      passwordHash: hashedPw,
      displayName:  'Administrator',
      role:         'owner',
      isActive:     true,
    })
  })

  // ── login ─────────────────────────────────────────────────────────────────

  it('login: returns user + token on valid credentials', async () => {
    const caller = authRouter.createCaller(makeCtx(db, null))
    const result = await caller.login({ username: 'admin', password: 'password123' })
    expect(result.token).toBe('test-token')
    expect(result.user.username).toBe('admin')
    expect(result.user.role).toBe('owner')
    expect(result.user.id).toBe(1)
  })

  it('login: does NOT return passwordHash in response', async () => {
    const caller = authRouter.createCaller(makeCtx(db, null))
    const result = await caller.login({ username: 'admin', password: 'password123' })
    expect(result.user).not.toHaveProperty('passwordHash')
  })

  it('login: throws UNAUTHORIZED for wrong password', async () => {
    const caller = authRouter.createCaller(makeCtx(db, null))
    await expect(
      caller.login({ username: 'admin', password: 'wrongpass' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('login: throws UNAUTHORIZED for unknown username', async () => {
    const caller = authRouter.createCaller(makeCtx(db, null))
    await expect(
      caller.login({ username: 'ghost', password: 'password123' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('login: throws UNAUTHORIZED for inactive user', async () => {
    const inactivePw = await bcrypt.hash('pass', 4)
    await db.insert(users).values({
      id:           2,
      username:     'inactive',
      passwordHash: inactivePw,
      displayName:  'Inactive',
      role:         'cashier',
      isActive:     false,
    })
    const caller = authRouter.createCaller(makeCtx(db, null))
    await expect(
      caller.login({ username: 'inactive', password: 'pass' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  // ── session ───────────────────────────────────────────────────────────────

  it('session: returns null when unauthenticated', async () => {
    const caller = authRouter.createCaller(makeCtx(db, null))
    expect(await caller.session()).toBeNull()
  })

  it('session: returns current user when authenticated', async () => {
    const caller = authRouter.createCaller(makeCtx(db, OWNER_USER))
    const user = await caller.session()
    expect(user?.id).toBe(1)
    expect(user?.username).toBe('admin')
  })

  // ── logout ────────────────────────────────────────────────────────────────

  it('logout: returns success when authenticated', async () => {
    const caller = authRouter.createCaller(makeCtx(db, OWNER_USER))
    expect(await caller.logout()).toEqual({ success: true })
  })

  it('logout: throws UNAUTHORIZED when not authenticated', async () => {
    const caller = authRouter.createCaller(makeCtx(db, null))
    await expect(caller.logout()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  // ── changePassword ────────────────────────────────────────────────────────

  it('changePassword: succeeds with correct current password', async () => {
    const caller = authRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.changePassword({
      currentPassword: 'password123',
      newPassword:     'newPassword456',
    })
    expect(result.success).toBe(true)
  })

  it('changePassword: new password actually works on next login', async () => {
    const admin = authRouter.createCaller(makeCtx(db, OWNER_USER))
    await admin.changePassword({ currentPassword: 'password123', newPassword: 'newPassword456' })

    const anon = authRouter.createCaller(makeCtx(db, null))
    const result = await anon.login({ username: 'admin', password: 'newPassword456' })
    expect(result.user.id).toBe(1)
  })

  it('changePassword: throws UNAUTHORIZED with wrong current password', async () => {
    const caller = authRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(
      caller.changePassword({ currentPassword: 'wrong', newPassword: 'newPassword456' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  it('changePassword: requires authentication', async () => {
    const caller = authRouter.createCaller(makeCtx(db, null))
    await expect(
      caller.changePassword({ currentPassword: 'password123', newPassword: 'newPassword456' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })
})
