import { ipcMain }           from 'electron'
import { app }               from 'electron'
import { join }              from 'path'
import { getDb, getDbPath }  from '../db/adapter'
import { appRouter }         from '@tradebook/shared/trpc/router'
import { sessionStore }      from '../services/auth-session'
import type { AppContext }   from '@tradebook/shared/trpc/context'
import { verifyLicenseKey }  from '../main/license'
import { loadLicenseState }  from '../main/license-store'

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
