import { app }                        from 'electron'
import { join }                        from 'path'
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'fs'

const LICENSE_FILE = join(app.getPath('userData'), 'tradebook-license.key')

/** Persist a license key string to disk. */
export function saveLicense(key: string): void {
  writeFileSync(LICENSE_FILE, key.trim(), 'utf-8')
}

/** Read the stored license key from disk. Returns null if no key is saved. */
export function loadLicense(): string | null {
  if (!existsSync(LICENSE_FILE)) return null
  try {
    const contents = readFileSync(LICENSE_FILE, 'utf-8').trim()
    return contents.length > 0 ? contents : null
  } catch {
    return null
  }
}

/** Delete the stored license key. */
export function clearLicense(): void {
  try {
    if (existsSync(LICENSE_FILE)) unlinkSync(LICENSE_FILE)
  } catch {
    // Ignore — file may already be gone
  }
}
