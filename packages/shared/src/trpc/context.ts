import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import type * as schema from '../schema/tables'

export type AppDB = LibSQLDatabase<typeof schema>

export interface AuthUser {
  id:          number
  username:    string
  displayName: string
  role:        'owner' | 'admin' | 'cashier' | 'viewer'
  /**
   * ACTIVE branch for this session — every router scopes data to it
   * (null = unrestricted, sees all branches).
   */
  branchId:    number | null
  /**
   * Branches this user is ALLOWED to work in (multi-branch managers).
   * Present and non-empty only for users with user_branches rows; such users
   * switch their active branch via auth.switchBranch, always within this set.
   */
  branchIds?:  number[]
}

/**
 * Platform-provided symmetric cipher for encrypting API secrets at rest.
 * Desktop: Electron safeStorage (OS keychain / DPAPI).
 * Web:     AES-256-GCM keyed from the ENCRYPTION_KEY env var.
 * Absent → secrets are stored in plaintext (legacy behaviour).
 */
export interface SecretCipher {
  encrypt(plain: string): string
  decrypt(cipher: string): string
}

export interface AppContext {
  /** Drizzle database instance (LibSQL for both desktop + server Phase 0) */
  db:   AppDB
  /** Currently authenticated user, null on public procedures */
  user: AuthUser | null
  /**
   * Create a session for the given user and return a token.
   * Desktop: stores UUID in in-process Map, returns UUID.
   * Web:     signs and returns a JWT.
   */
  createSession:  (user: AuthUser) => string | Promise<string>
  /**
   * Destroy the current session (logout).
   * Desktop: deletes the token from the in-process Map.
   * Web:     no-op (JWT is stateless; client discards token).
   */
  destroySession: () => void
  /** Absolute path to the SQLite database file (desktop only) */
  dbPath?: string
  /** Absolute path to the backup directory (desktop only) */
  backupDir?: string
  /**
   * Feature IDs unlocked by the current license key (desktop only).
   * Empty array = free tier. ['all'] = All-Inclusive bundle.
   * Optional to keep AppContext compatible with the web server package.
   */
  licenseFeatures?: string[]
  /** Cipher for API secrets at rest (settings.smsApiKey etc.). */
  secretCipher?: SecretCipher
  /** Request origin (web only) — recorded in audit logs. */
  requestIp?: string
  userAgent?: string
}
