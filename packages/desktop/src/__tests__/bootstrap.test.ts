/**
 * Phase 3 — Electron Main Process Tests
 * Tests DB bootstrap, session store, and IPC tRPC handler.
 * Electron APIs are mocked; DB runs in-memory via NODE_ENV=test.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// ── Mock electron BEFORE any imports that pull it in ────────────────────────
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn(() => '/tmp/tradebook-test'),
    isPackaged: false,
  },
  ipcMain: {
    handle: vi.fn(),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => false),
  },
}))

// ── Set test environment ─────────────────────────────────────────────────────
const originalNodeEnv = process.env.NODE_ENV
beforeEach(() => {
  process.env.NODE_ENV = 'test'
})
afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv
})

// ── Import modules under test ────────────────────────────────────────────────
import { initDb, getDb } from '../db/adapter'
import { registerTrpcHandler } from '../trpc/handler'
import { sessionStore } from '../services/auth-session'
import { ipcMain } from 'electron'

// ────────────────────────────────────────────────────────────────────────────
// 3.1 Database Initialization
// ────────────────────────────────────────────────────────────────────────────
describe('3.1 Database Initialization', () => {
  it('initDb resolves on first launch (in-memory)', async () => {
    await expect(initDb()).resolves.toBeUndefined()
  })

  it('getDb() returns database handle after initDb', async () => {
    await initDb()
    expect(() => getDb()).not.toThrow()
    expect(getDb()).toBeTruthy()
  })

  it('creates default admin user on first launch', async () => {
    await initDb()
    const db = getDb()
    const allUsers = await db.query.users.findMany()
    expect(allUsers.length).toBeGreaterThan(0)
    const admin = allUsers.find(u => u.username === 'admin')
    expect(admin).toBeDefined()
    expect(admin?.role).toBe('owner')
    expect(admin?.isActive).toBe(true)
  })

  it('creates default settings row (id=1)', async () => {
    await initDb()
    const db = getDb()
    const s = await db.query.settings.findFirst()
    expect(s).toBeDefined()
    expect(s?.id).toBe(1)
    expect(s?.businessName).toBe('My Business')
  })

  it('initDb is idempotent — running twice does not throw', async () => {
    await initDb()
    await expect(initDb()).resolves.toBeUndefined()
    // Second call should not duplicate the admin user
    const db = getDb()
    const allUsers = await db.query.users.findMany()
    // Each call creates a fresh :memory: db, so still 1 user
    expect(allUsers.length).toBe(1)
  })
})

// ────────────────────────────────────────────────────────────────────────────
// 3.2 Session Store
// ────────────────────────────────────────────────────────────────────────────
describe('3.2 Session Store', () => {
  it('creates a session and returns a UUID token', () => {
    const token = sessionStore.create({
      id: 1, username: 'admin', displayName: 'Administrator',
      role: 'owner', branchId: null,
    })
    expect(typeof token).toBe('string')
    expect(token.length).toBeGreaterThan(10)
  })

  it('get() returns the session entry for a valid token', () => {
    const token = sessionStore.create({
      id: 1, username: 'admin', displayName: 'Administrator',
      role: 'owner', branchId: null,
    })
    const entry = sessionStore.get(token)
    expect(entry).toBeDefined()
    expect(entry?.user.username).toBe('admin')
  })

  it('get() returns undefined for unknown token', () => {
    expect(sessionStore.get('not-a-real-token')).toBeUndefined()
  })

  it('delete() removes the session', () => {
    const token = sessionStore.create({
      id: 1, username: 'admin', displayName: 'Administrator',
      role: 'owner', branchId: null,
    })
    sessionStore.delete(token)
    expect(sessionStore.get(token)).toBeUndefined()
  })
})

// ────────────────────────────────────────────────────────────────────────────
// 3.3 IPC / tRPC Handler
// ────────────────────────────────────────────────────────────────────────────
describe('3.3 IPC tRPC Handler', () => {
  beforeEach(async () => {
    vi.mocked(ipcMain.handle).mockClear()
    await initDb()
  })

  it('registerTrpcHandler calls ipcMain.handle with "trpc" channel', () => {
    registerTrpcHandler()
    expect(vi.mocked(ipcMain.handle)).toHaveBeenCalledWith('trpc', expect.any(Function))
  })

  it('valid procedure call (auth.login) succeeds with correct credentials', async () => {
    registerTrpcHandler()
    const handleFn = vi.mocked(ipcMain.handle).mock.calls[0]?.[1] as Function
    expect(handleFn).toBeDefined()

    const result = await handleFn(
      {},
      { path: 'auth.login', type: 'mutation', input: { username: 'admin', password: 'admin123' } }
    )
    expect(result).toBeDefined()
    // Should return user + token
    expect((result as any).user?.username).toBe('admin')
  })

  it('invalid procedure name throws not-found error', async () => {
    registerTrpcHandler()
    const handleFn = vi.mocked(ipcMain.handle).mock.calls[0]?.[1] as Function
    await expect(
      handleFn({}, { path: 'nonexistent.procedure', type: 'query', input: undefined })
    ).rejects.toThrow()
  })

  it('unauthenticated call to protected procedure returns UNAUTHORIZED', async () => {
    registerTrpcHandler()
    const handleFn = vi.mocked(ipcMain.handle).mock.calls[0]?.[1] as Function
    // users.list is an adminProcedure — calling without a token (user=null) should throw
    await expect(
      handleFn({}, { path: 'users.list', type: 'query', input: { page: 1, perPage: 10 } })
    ).rejects.toThrow()
  })
})
