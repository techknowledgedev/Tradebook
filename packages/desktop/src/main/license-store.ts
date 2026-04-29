import { app }                        from 'electron'
import { join }                        from 'path'
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'fs'

// JSON state file replaces the old plain-text .key file.
const LICENSE_FILE = join(app.getPath('userData'), 'tradebook-license.json')
// Legacy plain-text key file (pre-v3.2) — migrated on first run.
const LEGACY_FILE  = join(app.getPath('userData'), 'tradebook-license.key')

export interface StoredLicense {
  /** Raw JWT string */
  key: string
  /** True once the activation server has confirmed this machine/key combination. */
  serverVerified: boolean
  /**
   * ISO timestamp of when an offline activation was first granted.
   * Null after server verifies the key (grace period resolved).
   */
  gracePeriodStart: string | null
}

/**
 * One-time migration: if the old plain-text .key file exists and the new
 * JSON file does not, convert it to an unverified StoredLicense so the
 * user keeps their license after upgrading, but enters the 30-day grace period.
 */
export function migrateLegacyLicense(): void {
  if (!existsSync(LEGACY_FILE) || existsSync(LICENSE_FILE)) return
  try {
    const raw = readFileSync(LEGACY_FILE, 'utf-8').trim()
    if (raw) {
      saveLicenseState({ key: raw, serverVerified: false, gracePeriodStart: new Date().toISOString() })
    }
    unlinkSync(LEGACY_FILE)
  } catch { /* ignore */ }
}

/** Persist the license state as JSON. */
export function saveLicenseState(state: StoredLicense): void {
  writeFileSync(LICENSE_FILE, JSON.stringify(state), 'utf-8')
}

/** Load the stored license state. Returns null if none exists or file is corrupt. */
export function loadLicenseState(): StoredLicense | null {
  if (!existsSync(LICENSE_FILE)) return null
  try {
    const raw = readFileSync(LICENSE_FILE, 'utf-8').trim()
    if (!raw) return null
    const obj = JSON.parse(raw) as Record<string, unknown>
    if (typeof obj['key'] !== 'string' || !obj['key']) return null
    return {
      key:              obj['key'] as string,
      serverVerified:   obj['serverVerified'] === true,
      gracePeriodStart: typeof obj['gracePeriodStart'] === 'string' ? obj['gracePeriodStart'] : null,
    }
  } catch {
    return null
  }
}

/** Delete the stored license state. */
export function clearLicenseState(): void {
  try {
    if (existsSync(LICENSE_FILE)) unlinkSync(LICENSE_FILE)
  } catch { /* ignore */ }
}
