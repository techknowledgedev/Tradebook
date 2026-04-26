import { describe, it, expect, beforeEach } from 'vitest'
import { createTestDb, makeCtx, OWNER_USER, CASHIER_USER, type TestDB } from '../../../test/db'
import { backupRouter } from '../backup'

describe('backup router', () => {
  let db: TestDB

  beforeEach(async () => {
    db = await createTestDb()
  })

  // ── create ────────────────────────────────────────────────────────────────

  it('create: throws error when not in desktop (no dbPath)', async () => {
    const caller = backupRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(caller.create()).rejects.toThrow('Backup is only available in the desktop app')
  })

  it('create: requires admin role', async () => {
    const caller = backupRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(caller.create()).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── restore ───────────────────────────────────────────────────────────────

  it('restore: throws error when not in desktop (no dbPath)', async () => {
    const caller = backupRouter.createCaller(makeCtx(db, OWNER_USER))
    await expect(
      caller.restore({ filePath: '/path/to/backup.db' }),
    ).rejects.toThrow('Restore is only available in the desktop app')
  })

  it('restore: requires admin role', async () => {
    const caller = backupRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(
      caller.restore({ filePath: '/path/to/backup.db' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── list ──────────────────────────────────────────────────────────────────

  it('list: returns empty array (stub)', async () => {
    const caller = backupRouter.createCaller(makeCtx(db, OWNER_USER))
    const result = await caller.list()
    expect(result).toEqual([])
  })

  it('list: requires admin role', async () => {
    const caller = backupRouter.createCaller(makeCtx(db, CASHIER_USER))
    await expect(caller.list()).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  // ── BUG #7 NOTE ───────────────────────────────────────────────────────────

  it('NOTE: Bug #7 cannot be fully tested until backup implementation', async () => {
    // Bug #7: Backup import should validate SQLite file header before overwriting
    // Current stub throws "not yet implemented" instead of actual logic
    // Full test would verify:
    // 1. Invalid file header rejects import
    // 2. Corrupted SQLite file does not overwrite current DB
    // 3. Successful import restores all data correctly
    expect(true).toBe(true)  // Placeholder test
  })
})
