/**
 * In-memory SQLite test database factory.
 * Uses raw SQL from the migration files instead of drizzle-kit migrate
 * so tests have no file-system dependency.
 */
import { createClient } from '@libsql/client'
import { drizzle }      from 'drizzle-orm/libsql'
import { mkdirSync, readFileSync, readdirSync } from 'fs'
import { join }         from 'path'
import { tmpdir }       from 'os'
import { randomUUID }   from 'crypto'
import * as schema      from '../schema/tables'
import type { AppDB }   from '../trpc/context'
import type { AuthUser } from '../trpc/context'

export type TestDB = AppDB

/** Create a fresh in-memory DB with the full schema applied */
export async function createTestDb(): Promise<TestDB> {
  const testDir = join(tmpdir(), 'tradebook-tests')
  mkdirSync(testDir, { recursive: true })
  const client = createClient({ url: `file:${join(testDir, `${randomUUID()}.db`)}` })
  const db     = drizzle(client, { schema }) as TestDB

  // Apply all migration SQL files in sorted order
  const migrationsDir = join(__dirname, '../../../desktop/migrations')
  const sqlFiles = readdirSync(migrationsDir)
    .filter(f => f.endsWith('.sql'))
    .sort()

  for (const file of sqlFiles) {
    const sql = readFileSync(join(migrationsDir, file), 'utf-8')
    // Strip `--` comment lines BEFORE splitting: a `;` inside a comment would
    // otherwise split mid-line and leave un-commented garbage fragments.
    const withoutComments = sql
      .split('\n')
      .filter(line => !line.trim().startsWith('--'))
      .join('\n')
    // Split on Drizzle's marker or plain semicolons; hand-written migrations use both styles.
    const statements = withoutComments
      .split(/-->\s*statement-breakpoint|;/)
      .map(s => s.trim())
      .filter(Boolean)
    for (const stmt of statements) {
      await client.execute(stmt)
    }
  }

  return db
}

/** Minimal AppContext builder for testing routers */
export function makeCtx(db: TestDB, user: AuthUser | null = null) {
  return {
    db,
    user,
    createSession: (_u: AuthUser) => 'test-token',
    destroySession: () => void 0,
    licenseFeatures: ['all'],
  }
}

/** A pre-built owner user for tests that need authentication */
export const OWNER_USER: AuthUser = {
  id:          1,
  username:    'admin',
  displayName: 'Administrator',
  role:        'owner',
  branchId:    null,
}

/** A pre-built cashier for restricted-access tests */
export const CASHIER_USER: AuthUser = {
  id:          2,
  username:    'cashier',
  displayName: 'Cashier',
  role:        'cashier',
  branchId:    null,
}
