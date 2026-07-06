import {
  app, BrowserWindow, shell, session,
  nativeTheme, ipcMain, dialog,
} from 'electron'
import { join }       from 'path'
import { writeFileSync, appendFileSync } from 'fs'
import { writeFile, unlink } from 'fs/promises'
import { pathToFileURL } from 'url'
import { optimizer }  from '@electron-toolkit/utils'
import { createClient } from '@libsql/client'
import { initDb, loadSyncConfig, saveSyncConfig, getSyncStatus, syncNow } from '../db/adapter'
import { registerTrpcHandler } from '../trpc/handler'
import { createMenu }         from './menu'
import { verifyLicenseKey }  from './license'
import { saveLicenseState, loadLicenseState, clearLicenseState, migrateLegacyLicense } from './license-store'
import { getMachineFingerprint } from './machine'

// Error logging for packaged app debugging
const logFile = join(app.getPath('userData'), 'error.log')
function logError(context: string, error: unknown): void {
  const timestamp = new Date().toISOString()
  const message = `[${timestamp}] ${context}: ${error instanceof Error ? error.stack : String(error)}\n`
  console.error(message)
  try {
    appendFileSync(logFile, message)
  } catch (e) {
    console.error('Failed to write to log file:', e)
  }
}

// Global error handlers
process.on('uncaughtException', (error) => {
  logError('Uncaught Exception (main)', error)
})

process.on('unhandledRejection', (reason) => {
  logError('Unhandled Rejection (main)', reason)
})

// Keep a global reference so GC doesn't close the window
let mainWindow: BrowserWindow | null = null

function isAllowedExternalUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') return false
    return [
      'accounts.google.com',
      'oauth2.googleapis.com',
      'www.googleapis.com',
      'wa.me',
      'api.whatsapp.com',
      'github.com',
    ].includes(parsed.hostname)
  } catch {
    return false
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width:           1280,
    height:          800,
    minWidth:        900,
    minHeight:       600,
    show:            false,
    autoHideMenuBar: false,
    backgroundColor: '#0f172a',
    icon:            join(__dirname, '../../../../assets/icons/icon.png'),
    title:           'TradeBook',
    titleBarStyle:   process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload:          join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox:          true,
      nodeIntegration:  false,
      webSecurity:      true,
      // Disable navigation to other origins
      navigateOnDragDrop: false,
    },
  })

  // Capture renderer console errors
  mainWindow.webContents.on('console-message', (_event, _level, message, line, sourceId) => {
    if (message.includes('error') || message.includes('Error')) {
      logError('Renderer Console', `${message} (${sourceId}:${line})`)
    }
  })

  // Capture renderer process crashes
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logError('Renderer Process Gone', `Reason: ${details.reason}, Exit Code: ${details.exitCode}`)
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow!.show()
    if (process.env.NODE_ENV === 'development') {
      mainWindow!.webContents.openDevTools({ mode: 'detach' })
    }
  })

  // Log if window fails to show
  setTimeout(() => {
    if (mainWindow && !mainWindow.isVisible()) {
      logError('Window Visibility', 'Window failed to show after 5 seconds')
    }
  }, 5000)

  // Open external links in the OS browser, not in the app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  // Block navigation away from app origin
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const appUrl = mainWindow?.webContents.getURL()
    if (appUrl && !url.startsWith(new URL(appUrl).origin)) {
      event.preventDefault()
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL).catch((err) => {
      logError('Load URL Failed', err)
    })
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html')).catch((err) => {
      logError('Load File Failed', err)
    })
  }
}

async function bootstrap(): Promise<void> {
  // ── Security: enforce strict CSP via session headers ───────────────────────
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self' 'unsafe-inline' blob: data:; " +
          "script-src 'self' 'unsafe-inline' 'unsafe-eval'; " +
          "img-src 'self' data: blob:;",
        ],
      },
    })
  })

  // ── Pending DB restore (from Google Drive restore) ─────────────────────────
  {
    const { existsSync, renameSync } = await import('node:fs')
    const { join: pjoin }            = await import('node:path')
    const pendingRestore = pjoin(app.getPath('userData'), 'tradebook.restore.db')
    const dbPath         = pjoin(app.getPath('userData'), 'tradebook.db')
    if (existsSync(pendingRestore)) {
      try {
        renameSync(pendingRestore, dbPath)
        logError('DB Restore', 'Pending restore applied successfully')
      } catch (e) {
        logError('DB Restore Failed', e)
      }
    }
  }

  // ── Init database ──────────────────────────────────────────────────────────
  try {
    await initDb()
  } catch (err) {
    logError('Database Init Failed', err)
    throw err
  }

  // ── Register tRPC IPC handler ───────────────────────────────────────────────
  registerTrpcHandler()

  // ── Application menu ────────────────────────────────────────────────────────
  createMenu(() => mainWindow ?? undefined)

  // ── Theme sync ──────────────────────────────────────────────────────────────
  ipcMain.handle('get-dark-mode', () => nativeTheme.shouldUseDarkColors)
  
  // ── Error log path (for user troubleshooting) ──────────────────────────────
  ipcMain.handle('get-log-path', () => logFile)

  // ── Cloud Sync (Beta): LibSQL embedded replica config ──────────────────────
  // Config changes require an app restart because the DB client must be
  // recreated with the sync URL.
  ipcMain.handle('sync:get-config', () => {
    const config = loadSyncConfig()
    // never send the auth token back to the renderer — only whether one is set
    return config ? { url: config.url, hasToken: !!config.authToken, intervalSec: config.intervalSec ?? 300 } : null
  })
  ipcMain.handle('sync:set-config', (_event, config: { url: string; authToken?: string; intervalSec?: number } | null) => {
    if (config === null) { saveSyncConfig(null); return { ok: true } }
    if (!/^(libsql|https|wss):\/\//.test(config.url ?? '')) {
      return { ok: false, error: 'Sync URL must start with libsql://, https:// or wss://' }
    }
    const existing = loadSyncConfig()
    saveSyncConfig({
      url:         config.url.trim(),
      // empty token field on save = keep the existing stored token
      authToken:   config.authToken?.trim() || existing?.authToken || undefined,
      intervalSec: Math.max(30, config.intervalSec ?? 300),
    })
    return { ok: true }
  })
  ipcMain.handle('sync:status', () => getSyncStatus())
  ipcMain.handle('sync:now', () => syncNow())

  // ── File picker dialog ─────────────────────────────────────────────────────
  ipcMain.handle('select-file', async (_event, filters?: Electron.FileFilter[]) => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: filters ?? [{ name: 'All Files', extensions: ['*'] }],
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })

  // ── Printer: list available printers ───────────────────────────────────────
  ipcMain.handle('get-printers', async () => {
    try {
      const printers = await mainWindow?.webContents.getPrintersAsync() ?? []
      return printers.map((p) => ({ name: p.name, isDefault: p.isDefault, status: p.status }))
    } catch {
      return []
    }
  })

  // ── Printer: print invoice (A4/A5) without OS dialog ──────────────────────
  ipcMain.handle('print-invoice', (_event, printerName?: string) => {
    return new Promise<{ success: boolean; error?: string }>((resolve) => {
      if (!mainWindow) { resolve({ success: false, error: 'No window' }); return }
      mainWindow.webContents.print(
        {
          silent:          true,
          printBackground: true,
          deviceName:      printerName ?? '',
          color:           false,
          margins:         { marginType: 'none' },
        },
        (success, errorType) => resolve({ success, error: errorType ?? undefined }),
      )
    })
  })

  // ── Printer: print pre-rendered document pages (single source of truth) ────
  // The renderer rasterises the generated PDF to page images (pdf.js) and sends
  // a self-contained white HTML document here. Printing plain HTML silently is
  // reliable — printing the Chromium PDF viewer is not (it prints gray chrome).
  ipcMain.handle('print-pages', async (_event, html: string, printerName?: string) => {
    const tmpPath = join(app.getPath('temp'), `tradebook-print-${Date.now()}.html`)
    try {
      await writeFile(tmpPath, html, 'utf-8')
    } catch (err) {
      return { success: false, error: `Failed to write temp print file: ${String(err)}` }
    }
    return new Promise<{ success: boolean; error?: string }>((resolve) => {
      const win = new BrowserWindow({
        show: false,
        webPreferences: {
          contextIsolation: true,
          sandbox:          true,
          nodeIntegration:  false,
        },
      })
      let settled = false
      const finish = (result: { success: boolean; error?: string }): void => {
        if (settled) return
        settled = true
        win.destroy()
        unlink(tmpPath).catch(() => { /* temp file cleanup is best-effort */ })
        resolve(result)
      }
      win.webContents.on('did-finish-load', () => {
        // Small delay so the embedded page images finish decoding
        setTimeout(() => {
          win.webContents.print(
            {
              silent:          true,
              printBackground: true,
              deviceName:      printerName ?? '',
              margins:         { marginType: 'none' },
            },
            (success, errorType) => finish({ success, error: errorType || undefined }),
          )
        }, 400)
      })
      win.webContents.on('did-fail-load', (_e, _code, desc) => finish({ success: false, error: desc }))
      setTimeout(() => finish({ success: false, error: 'Print timed out' }), 30_000)
      void win.loadURL(pathToFileURL(tmpPath).toString())
    })
  })

  // ── Printer: print thermal receipt (80mm) without OS dialog ───────────────
  ipcMain.handle('print-thermal', (_event, printerName?: string) => {
    return new Promise<{ success: boolean; error?: string }>((resolve) => {
      if (!mainWindow) { resolve({ success: false, error: 'No window' }); return }
      mainWindow.webContents.print(
        {
          silent:          true,
          printBackground: false,
          deviceName:      printerName ?? '',
          color:           false,
          margins:         { marginType: 'custom', top: 3, bottom: 3, left: 3, right: 3 },
        },
        (success, errorType) => resolve({ success, error: errorType ?? undefined }),
      )
    })
  })

  // ── License: activate a key ────────────────────────────────────────────────
  //
  //  Rules:
  //  1. If no license exists (first-time): offline is allowed with a 30-day grace period.
  //  2. If a server-verified license exists and user enters a NEW key: internet required.
  //  3. Once online and server confirms the seat, license is marked serverVerified=true.
  //  4. All subsequent feature checks are purely offline (JWT + embedded public key).
  //
  ipcMain.handle('license:activate', async (_event, key: string) => {
    const payload = await verifyLicenseKey(key)
    if (!payload) return { valid: false, error: 'Invalid or expired license key.' }

    const existing  = loadLicenseState()
    const sameKey   = existing?.key.trim() === key.trim()
    // Switching to a NEW key while a server-verified license exists → internet is mandatory.
    const requiresInternet = existing !== null && existing.serverVerified && !sameKey

    const fingerprint = getMachineFingerprint()
    let serverOk      = false
    let rejectError: string | null = null

    try {
      const res = await fetch('http://localhost:4000/register', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ licenseKey: key, machineFingerprint: fingerprint }),
        signal:  AbortSignal.timeout(8000),
      })
      if (res.ok) {
        serverOk = true
      } else {
        const data = await res.json().catch(() => ({})) as { reason?: string }
        if (data.reason === 'seat_limit_reached') {
          rejectError = 'Seat limit reached for this license key. Contact support to add more seats.'
        } else if (data.reason === 'key_revoked') {
          rejectError = 'This license key has been revoked. Contact support.'
        } else {
          rejectError = 'Activation server rejected this key. Please try again.'
        }
      }
    } catch {
      // Server unreachable — proceed to offline-grace logic below.
    }

    // Hard reject from server (seat limit, revoked, etc.)
    if (rejectError) return { valid: false, error: rejectError }

    if (!serverOk) {
      // Offline — switching to a new key requires internet.
      if (requiresInternet) {
        return {
          valid:  false,
          error:  'Internet connection required to activate a new license key. Your existing license remains active.',
        }
      }
      // First-time or same-key retry → grant / continue offline grace period.
      const gracePeriodStart = (sameKey && existing?.gracePeriodStart)
        ? existing.gracePeriodStart
        : new Date().toISOString()
      saveLicenseState({ key: key.trim(), serverVerified: false, gracePeriodStart })
      const daysElapsed  = Math.floor((Date.now() - new Date(gracePeriodStart).getTime()) / (1000 * 60 * 60 * 24))
      const graceDaysLeft = Math.max(0, 30 - daysElapsed)
      return { valid: true, payload: { ...payload, gracePeriod: true, graceDaysLeft }, gracePeriod: true, graceDaysLeft }
    }

    // Server confirmed the seat — persist as fully verified.
    saveLicenseState({ key: key.trim(), serverVerified: true, gracePeriodStart: null })
    return { valid: true, payload: { ...payload, gracePeriod: false, graceDaysLeft: null } }
  })

  // ── License: return current status ─────────────────────────────────────────
  // Also enforces grace-period expiry: if 30 days elapsed without server
  // verification, the license is cleared and null is returned.
  ipcMain.handle('license:status', async () => {
    const state = loadLicenseState()
    if (!state) return null
    const payload = await verifyLicenseKey(state.key)
    if (!payload) { clearLicenseState(); return null }

    if (!state.serverVerified && state.gracePeriodStart) {
      const daysElapsed  = Math.floor((Date.now() - new Date(state.gracePeriodStart).getTime()) / (1000 * 60 * 60 * 24))
      const graceDaysLeft = Math.max(0, 30 - daysElapsed)
      if (graceDaysLeft === 0) {
        clearLicenseState()
        return null  // grace expired — premium features disabled
      }
      return { ...payload, gracePeriod: true, graceDaysLeft }
    }

    return { ...payload, gracePeriod: false, graceDaysLeft: null }
  })

  // ── License: remove stored key ────────────────────────────────────────────
  ipcMain.handle('license:clear', () => {
    clearLicenseState()
  })

  // ── WhatsApp share ────────────────────────────────────────────────────────
  ipcMain.handle('share:whatsapp', (_event, phone: string, message: string) => {
    const encoded = encodeURIComponent(message)
    const clean   = (phone ?? '').replace(/\D/g, '')
    const url     = clean
      ? `https://wa.me/${clean}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`
    shell.openExternal(url)
  })

  ipcMain.handle('whatsapp:send-document', async (_event, payload: {
    phoneNumberId: string
    accessToken:   string
    to:            string
    filename:      string
    caption:       string
    pdfBase64:     string
  }) => {
    const phoneNumberId = payload.phoneNumberId?.trim()
    const accessToken   = payload.accessToken?.trim()
    const to            = (payload.to ?? '').replace(/\D/g, '').replace(/^0+/, '')
    if (!phoneNumberId || !accessToken) return { ok: false, error: 'Missing WhatsApp API credentials' }
    if (!to) return { ok: false, error: 'Missing customer WhatsApp number with country code' }

    try {
      const pdfBase64 = payload.pdfBase64.replace(/^data:application\/pdf;[^,]*,/, '')
      const pdfBlob   = new Blob([Buffer.from(pdfBase64, 'base64')], { type: 'application/pdf' })
      const graphBase = 'https://graph.facebook.com/v20.0'

      const form = new FormData()
      form.append('messaging_product', 'whatsapp')
      form.append('type', 'application/pdf')
      form.append('file', pdfBlob, payload.filename || 'tradebook-document.pdf')

      const uploadResp = await fetch(`${graphBase}/${phoneNumberId}/media`, {
        method:  'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
        body:    form,
        signal:  AbortSignal.timeout(20_000),
      })
      const uploadJson = await uploadResp.json().catch(() => ({})) as { id?: string; error?: { message?: string } }
      if (!uploadResp.ok || !uploadJson.id) {
        return { ok: false, error: uploadJson.error?.message ?? `Media upload failed (${uploadResp.status})` }
      }

      const sendResp = await fetch(`${graphBase}/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization:  `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to,
          type: 'document',
          document: {
            id:       uploadJson.id,
            filename: payload.filename || 'tradebook-document.pdf',
            caption:  payload.caption,
          },
        }),
        signal: AbortSignal.timeout(20_000),
      })
      const sendJson = await sendResp.json().catch(() => ({})) as { error?: { message?: string } }
      if (!sendResp.ok) {
        return { ok: false, error: sendJson.error?.message ?? `WhatsApp send failed (${sendResp.status})` }
      }
      return { ok: true }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, error: msg }
    }
  })

  // ── SMS: send via Fast2SMS REST API ───────────────────────────────────────
  //  Sends message from main process to avoid CORS issues in the renderer.
  //  payload: { apiKey, senderId, phone, message }
  //  Returns: { ok: boolean; error?: string }
  ipcMain.handle('sms:send', async (_event, payload: {
    apiKey:   string
    senderId: string
    phone:    string
    message:  string
  }) => {
    const { apiKey, senderId, phone, message } = payload
    const clean = (phone ?? '').replace(/\D/g, '').replace(/^0+/, '')
    if (!clean || !apiKey) return { ok: false, error: 'Missing phone or API key' }
    try {
      const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: { authorization: apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          route:    'dlt',
          sender_id: senderId || 'TRDBOK',
          message,
          language: 'english',
          flash:    0,
          numbers:  clean,
        }),
        signal: AbortSignal.timeout(12_000),
      })
      const json = await resp.json() as { return: boolean; message?: string[] }
      if (json.return) return { ok: true }
      return { ok: false, error: (json.message ?? []).join('; ') }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, error: msg }
    }
  })

  // ── Google Drive Cloud Backup ──────────────────────────────────────────────
  //  Uses OAuth 2.0 Authorization Code + PKCE (no client secret required).
  //  Refresh token is encrypted via safeStorage and stored in userData folder.
  //  IPC surface:
  //    backup:gdrive:isConnected  → boolean
  //    backup:gdrive:auth         → { ok: true } | throws
  //    backup:gdrive:disconnect   → void
  //    backup:gdrive:upload       → { id, name, createdTime }
  //    backup:gdrive:list         → [{ id, name, createdTime, size }]
  //    backup:gdrive:restore      → void (downloads, schedules DB swap on restart)
  //  clientId is supplied by the renderer (from Settings.googleClientId).
  {
    const { safeStorage }    = await import('electron')
    const { createHash, randomBytes } = await import('node:crypto')
    const http               = await import('node:http')
    const { existsSync, readFileSync, writeFileSync, unlinkSync } = await import('node:fs')
    const { join: pjoin }    = await import('node:path')

    const TOKEN_PATH = pjoin(app.getPath('userData'), 'gdrive_token.bin')
    let cachedRefreshToken: string | null = null

    function loadToken(): string | null {
      if (cachedRefreshToken) return cachedRefreshToken
      try {
        if (existsSync(TOKEN_PATH)) {
          const buf = readFileSync(TOKEN_PATH)
          cachedRefreshToken = safeStorage.decryptString(buf)
          return cachedRefreshToken
        }
      } catch { /* decrypt failure = ignore */ }
      return null
    }
    function saveToken(token: string): void {
      cachedRefreshToken = token
      writeFileSync(TOKEN_PATH, safeStorage.encryptString(token))
    }
    async function validateRestoreDatabase(buffer: Buffer): Promise<void> {
      const tmpPath = pjoin(app.getPath('userData'), `tradebook.restore.${Date.now()}.tmp.db`)
      writeFileSync(tmpPath, buffer)
      try {
        const client = createClient({ url: `file:${tmpPath}` })
        const result = await client.execute({
          sql: "select name from sqlite_master where type = 'table' and name in ('settings', 'users', 'sale_invoices')",
          args: [],
        })
        const names = new Set(result.rows.map((row) => String(row['name'])))
        for (const table of ['settings', 'users', 'sale_invoices']) {
          if (!names.has(table)) throw new Error(`Backup database is missing required table: ${table}`)
        }
      } finally {
        try { unlinkSync(tmpPath) } catch { /* ignore temp cleanup failures */ }
      }
    }
    function clearToken(): void {
      cachedRefreshToken = null
      try { if (existsSync(TOKEN_PATH)) unlinkSync(TOKEN_PATH) } catch { /* ignore */ }
    }

    async function getAccessToken(clientId: string): Promise<string> {
      const refresh = loadToken()
      if (!refresh) throw new Error('Not connected to Google Drive. Please authorise first.')
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id:     clientId,
          grant_type:    'refresh_token',
          refresh_token: refresh,
        }),
        signal: AbortSignal.timeout(15_000),
      })
      const data = await res.json() as { access_token?: string; error?: string }
      if (!data.access_token) throw new Error(data.error ?? 'Failed to refresh token')
      return data.access_token
    }

    function findFreePort(): Promise<number> {
      return new Promise((resolve, reject) => {
        const srv = http.createServer()
        srv.listen(0, '127.0.0.1', () => {
          const addr = srv.address()
          srv.close(() => resolve(typeof addr === 'object' && addr ? addr.port : 0))
        })
        srv.on('error', reject)
      })
    }

    ipcMain.handle('backup:gdrive:isConnected', () => !!loadToken())

    ipcMain.handle('backup:gdrive:disconnect', () => { clearToken() })

    ipcMain.handle('backup:gdrive:auth', async (_ev, clientId: string) => {
      if (!clientId?.trim()) throw new Error('Google Client ID is required. Enter it in Settings → Backup.')
      const verifier   = randomBytes(32).toString('base64url')
      const challenge  = createHash('sha256').update(verifier).digest('base64url')
      const port       = await findFreePort()
      const redirectUri = `http://127.0.0.1:${port}/callback`

      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      authUrl.searchParams.set('client_id',             clientId)
      authUrl.searchParams.set('redirect_uri',          redirectUri)
      authUrl.searchParams.set('response_type',         'code')
      authUrl.searchParams.set('scope',                 'https://www.googleapis.com/auth/drive.file')
      authUrl.searchParams.set('code_challenge',        challenge)
      authUrl.searchParams.set('code_challenge_method', 'S256')
      authUrl.searchParams.set('access_type',           'offline')
      authUrl.searchParams.set('prompt',                'consent')
      shell.openExternal(authUrl.toString())

      // Receive auth code via temporary localhost server
      const code = await new Promise<string>((resolve, reject) => {
        const server = http.createServer((req, res) => {
          try {
            const url    = new URL(req.url ?? '/', `http://127.0.0.1:${port}`)
            const code   = url.searchParams.get('code')
            const errMsg = url.searchParams.get('error')
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
            res.end('<html><body style="font-family:sans-serif;padding:40px"><h2>✅ Authorization complete!</h2><p>You can close this tab and return to TradeBook.</p></body></html>')
            server.close()
            if (code) resolve(code); else reject(new Error(errMsg ?? 'No code received'))
          } catch (e) { reject(e) }
        })
        server.listen(port, '127.0.0.1')
        setTimeout(() => { server.close(); reject(new Error('Authorization timed out (2 min)')) }, 120_000)
      })

      // Exchange code for tokens
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id:     clientId,
          redirect_uri:  redirectUri,
          grant_type:    'authorization_code',
          code_verifier: verifier,
        }),
        signal: AbortSignal.timeout(15_000),
      })
      const tokens = await tokenRes.json() as { refresh_token?: string; access_token?: string; error?: string }
      if (!tokens.refresh_token) throw new Error(tokens.error ?? 'Google did not return a refresh token. Ensure "access_type=offline" and "prompt=consent" are set.')
      saveToken(tokens.refresh_token)
      return { ok: true }
    })

    ipcMain.handle('backup:gdrive:upload', async (_ev, clientId: string) => {
      const accessToken = await getAccessToken(clientId)
      // Get the SQLite DB path from adapter
      const dbPath = pjoin(app.getPath('userData'), 'tradebook.db')
      if (!existsSync(dbPath)) throw new Error('Database file not found at ' + dbPath)
      const dbBytes  = readFileSync(dbPath)
      const fileName = `tradebook-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`

      // Multipart upload to Drive
      const boundary = '-------TradeBookBackupBoundary'
      const metadata  = JSON.stringify({ name: fileName, mimeType: 'application/octet-stream', parents: ['root'] })
      const metaPart  = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n`
      const dataPart  = `--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`
      const endPart   = `\r\n--${boundary}--`
      const body      = Buffer.concat([
        Buffer.from(metaPart),
        Buffer.from(dataPart),
        dbBytes,
        Buffer.from(endPart),
      ])

      const uploadRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,createdTime', {
        method:  'POST',
        headers: {
          Authorization:  `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
        signal: AbortSignal.timeout(120_000),
      })
      if (!uploadRes.ok) {
        const txt = await uploadRes.text()
        throw new Error(`Drive upload failed (${uploadRes.status}): ${txt}`)
      }
      return await uploadRes.json()
    })

    ipcMain.handle('backup:gdrive:list', async (_ev, clientId: string) => {
      const accessToken = await getAccessToken(clientId)
      const q = encodeURIComponent("name contains 'tradebook-backup' and mimeType = 'application/octet-stream' and trashed = false")
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,createdTime,size)&orderBy=createdTime desc&pageSize=20`,
        { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000) }
      )
      if (!res.ok) throw new Error(`Drive list failed (${res.status})`)
      const data = await res.json() as { files: Array<{ id: string; name: string; createdTime: string; size?: string }> }
      return data.files ?? []
    })

    ipcMain.handle('backup:gdrive:restore', async (_ev, clientId: string, fileId: string) => {
      const accessToken = await getAccessToken(clientId)
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal:  AbortSignal.timeout(120_000),
      })
      if (!res.ok) throw new Error(`Drive download failed (${res.status})`)
      const buf = Buffer.from(await res.arrayBuffer())
      await validateRestoreDatabase(buf)
      // Write to a "pending restore" path — actual swap happens on next app start
      const pendingPath = pjoin(app.getPath('userData'), 'tradebook.restore.db')
      writeFileSync(pendingPath, buf)
      // Schedule app restart
      app.relaunch({ args: ['--restore-db'] })
      app.quit()
    })
  }

  // ── License: daily background verification ────────────────────────────────
  //
  //  • If license is unverified (grace period): try to reach server each day.
  //    Success → marks serverVerified=true, sends 'license:verified' to renderer.
  //    Failure after 30 days → clears license, sends 'license:grace_expired'.
  //  • If license is server-verified: periodic revocation check.
  //    Key revoked → clears license, sends 'license:revoked'.
  //
  const ONE_DAY_MS = 24 * 60 * 60 * 1000
  setInterval(async () => {
    const state = loadLicenseState()
    if (!state) return
    const fingerprint = getMachineFingerprint()
    try {
      const res = await fetch('http://localhost:4000/register/verify', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ licenseKey: state.key, machineFingerprint: fingerprint }),
        signal:  AbortSignal.timeout(10000),
      })
      if (res.ok) {
        const data = await res.json() as { valid: boolean; reason?: string }
        if (data.valid) {
          if (!state.serverVerified) {
            // Grace period resolved — license confirmed by server.
            saveLicenseState({ ...state, serverVerified: true, gracePeriodStart: null })
            BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('license:verified'))
          }
        } else if (data.reason === 'key_revoked') {
          clearLicenseState()
          BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('license:revoked'))
        }
      }
    } catch {
      // Server offline — check if grace period has elapsed.
      if (!state.serverVerified && state.gracePeriodStart) {
        const daysElapsed = Math.floor((Date.now() - new Date(state.gracePeriodStart).getTime()) / (1000 * 60 * 60 * 24))
        if (daysElapsed >= 30) {
          clearLicenseState()
          BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('license:grace_expired'))
        }
      }
    }
  }, ONE_DAY_MS)

  // Migrate old plain-text .key file to JSON state (one-time, safe no-op if already done).
  migrateLegacyLicense()

  createWindow()
}

// ── Lifecycle ──────────────────────────────────────────────────────────────
app.whenReady().then(bootstrap).catch((err) => {
  logError('Bootstrap Failed', err)
  console.error('Bootstrap failed:', err)
  process.exit(1)
})

// Log startup
try {
  writeFileSync(logFile, `[${new Date().toISOString()}] TradeBook starting...\n`)
} catch (e) {
  console.error('Failed to initialize log file:', e)
}

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// Prevent second instance
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })
}
