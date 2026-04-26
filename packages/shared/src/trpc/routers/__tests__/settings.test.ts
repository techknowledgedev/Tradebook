import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, CASHIER_USER, type TestDB } from '../../../test/db'
import { settingsRouter } from '../settings'
import { settings, users } from '../../../schema/tables'

describe('settings router', () => {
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

  // ── get ───────────────────────────────────────────────────────────────────

  it('get: returns null when no settings row exists', async () => {
    const caller = settingsRouter.createCaller(makeCtx(db, OWNER_USER))
    expect(await caller.get()).toBeNull()
  })

  it('get: returns settings with businessLogoBase64 and no raw businessLogo', async () => {
    await db.insert(settings).values({ id: 1, businessName: 'Acme Corp' })
    const caller = settingsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.get()
    expect(result).not.toBeNull()
    expect(result!.businessName).toBe('Acme Corp')
    expect(result).toHaveProperty('businessLogoBase64')
    // businessLogo is stripped to undefined (key present but undefined)
    expect(result!.businessLogo).toBeUndefined()
  })

  it('get: requires authentication', async () => {
    const caller = settingsRouter.createCaller(makeCtx(db, null))
    await expect(caller.get()).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
  })

  // ── update ────────────────────────────────────────────────────────────────

  it('update: modifies settings fields', async () => {
    await db.insert(settings).values({ id: 1, businessName: 'Old Name' })
    const caller = settingsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.update({ businessName: 'New Name', currencyCode: 'USD' })
    expect(result!.businessName).toBe('New Name')
    expect(result!.currencyCode).toBe('USD')
  })

  it('update: requires admin role', async () => {
    await db.insert(settings).values({ id: 1 })
    const caller = settingsRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(caller.update({ businessName: 'Hack' })).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('update: clears logo when empty string provided', async () => {
    await db.insert(settings).values({ id: 1 })
    const caller = settingsRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.update({ businessLogoBase64: '' })
    expect(result!.businessLogoBase64).toBeNull()
  })
})
