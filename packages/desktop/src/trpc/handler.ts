import { ipcMain }           from 'electron'
import { app, safeStorage }  from 'electron'
import { join }              from 'path'
import { getDb, getDbPath }  from '../db/adapter'
import { appRouter }         from '@tradebook/shared/trpc/router'
import { sessionStore }      from '../services/auth-session'
import type { AppContext, SecretCipher } from '@tradebook/shared/trpc/context'
import { verifyLicenseKey }  from '../main/license'
import { loadLicenseState }  from '../main/license-store'

/**
 * API-secret cipher backed by Electron safeStorage (DPAPI on Windows,
 * Keychain on macOS). Undefined when OS encryption is unavailable —
 * the settings router then falls back to plaintext storage.
 */
function getSecretCipher(): SecretCipher | undefined {
  try {
    if (!safeStorage?.isEncryptionAvailable()) return undefined
    return {
      encrypt: (plain)  => safeStorage.encryptString(plain).toString('base64'),
      decrypt: (cipher) => safeStorage.decryptString(Buffer.from(cipher, 'base64')),
    }
  } catch {
    // safeStorage unavailable (e.g. app not ready, test environment) → plaintext fallback
    return undefined
  }
}

type IpcTrpcPayload = {
  path:  string
  type:  'query' | 'mutation'
  input: unknown
  token?: string
}

export function registerTrpcHandler(): void {
  ipcMain.handle('trpc', async (_event, payload: IpcTrpcPayload) => {
    const { path, input, token } = payload

    const sessionEntry = token ? sessionStore.get(token) : null
    const user         = sessionEntry?.user ?? null

    // Load license features for this request
    const licenseState   = loadLicenseState()
    const licensePayload = licenseState ? await verifyLicenseKey(licenseState.key) : null
    const licenseFeatures = licensePayload?.features ?? []

    const ctx: AppContext = {
      db:   getDb() as AppContext['db'],
      user,
      createSession: (authUser) => {
        const newToken = sessionStore.create(authUser)
        return newToken
      },
      destroySession: () => {
        if (token) sessionStore.delete(token)
      },
      dbPath:    getDbPath(),
      backupDir: join(app.getPath('userData'), 'backups'),
      licenseFeatures,
      secretCipher: getSecretCipher(),
    }

    // Navigate the nested router caller using dot-path (e.g. "auth.login")
    const caller   = appRouter.createCaller(ctx)
    const segments = path.split('.')
    let   handler: unknown = caller
    for (const seg of segments) {
      handler = (handler as Record<string, unknown>)[seg]
      if (!handler) throw new Error(`tRPC procedure not found: ${path}`)
    }

    return (handler as (input: unknown) => Promise<unknown>)(input)
  })
}
