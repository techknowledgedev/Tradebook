import { describe, it, expect, beforeAll, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, type TestDB } from '../../../test/db'
import { authRouter } from '../auth'
import { usersRouter } from '../users'
import { users } from '../../../schema/tables'
import bcrypt from 'bcryptjs'

let hashedPw: string

beforeAll(async () => {
  hashedPw = await bcrypt.hash('admin123', 4)
})

describe('security: passwordHash never exposed (Bug #5)', () => {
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

  it('auth.login: does not return passwordHash', async () => {
    const caller = authRouter.createCaller(makeCtx(db, null))
    const result = await caller.login({ username: 'admin', password: 'admin123' })
    expect(result.user).toBeDefined()
    expect(result.user).not.toHaveProperty('passwordHash')
    expect(result.token).toBeDefined()
  })

  it('auth.session: does not return passwordHash', async () => {
    const caller = authRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.session()
    expect(result).toBeDefined()
    expect(result).not.toHaveProperty('passwordHash')
  })

  it('users.list: does not return passwordHash', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list()
    expect(result).toHaveLength(1)
    expect(result[0]).not.toHaveProperty('passwordHash')
  })

  it('users.create: does not return passwordHash', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.create({
      username:    'cashier1',
      password:    'password123',
      displayName: 'Cashier One',
      role:        'cashier',
      isActive:    true,
    })
    expect(result).toBeDefined()
    expect(result).not.toHaveProperty('passwordHash')
  })

  it('users.update: does not return passwordHash', async () => {
    const caller = usersRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.update({
      id:          1,
      displayName: 'Updated Admin',
    })
    expect(result).toBeDefined()
    expect(result).not.toHaveProperty('passwordHash')
  })
})
