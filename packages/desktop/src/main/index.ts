import {
  app, BrowserWindow, shell, session,
  nativeTheme, ipcMain, dialog,
} from 'electron'
import { join }       from 'path'
import { writeFileSync, appendFileSync } from 'fs'
import { optimizer }  from '@electron-toolkit/utils'
import { initDb }            from '../db/adapter'
import { registerTrpcHandler } from '../trpc/handler'
import { createMenu }         from './menu'
import { verifyLicenseKey }  from './license'
import { saveLicense, loadLicense, clearLicense } from './license-store'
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
    if (url.startsWith('https:') || url.startsWith('http:')) {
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
  ipcMain.handle('license:activate', async (_event, key: string) => {
    const payload = await verifyLicenseKey(key)
    if (!payload) return { valid: false, error: 'Invalid or expired license key.' }
    saveLicense(key)

    // Soft seat-enforcement: register with local admin server (non-blocking)
    const fingerprint = getMachineFingerprint()
    try {
      const res = await fetch('http://localhost:4000/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: key, machineFingerprint: fingerprint }),
        signal: AbortSignal.timeout(5000),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({})) as { reason?: string }
        const reason = data?.reason
        if (reason === 'seat_limit_reached') {
          clearLicense()
          return { valid: false, error: 'Seat limit reached for this license key. Contact support.' }
        }
        if (reason === 'key_revoked') {
          clearLicense()
          return { valid: false, error: 'This license key has been revoked. Contact support.' }
        }
      }
    } catch {
      // Admin server offline — allow activation anyway (offline grace)
    }

    return { valid: true, payload }
  })

  // ── License: return current status (load + verify key from disk) ──────────
  ipcMain.handle('license:status', async () => {
    const key = loadLicense()
    if (!key) return null
    return await verifyLicenseKey(key)
  })

  // ── License: remove stored key ────────────────────────────────────────────
  ipcMain.handle('license:clear', () => {
    clearLicense()
  })

  // ── License: periodic background verify (every 30 days) ──────────────────
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000
  setInterval(async () => {
    const key = loadLicense()
    if (!key) return
    const fingerprint = getMachineFingerprint()
    try {
      const res = await fetch('http://localhost:4000/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: key, machineFingerprint: fingerprint }),
        signal: AbortSignal.timeout(10000),
      })
      if (res.ok) {
        const data = await res.json() as { valid: boolean; reason?: string }
        if (!data.valid && (data.reason === 'key_revoked')) {
          clearLicense()
          // Notify renderer that license was revoked
          BrowserWindow.getAllWindows().forEach((w) => {
            w.webContents.send('license:revoked')
          })
        }
      }
    } catch {
      // Server offline — do nothing (offline grace period)
    }
  }, THIRTY_DAYS_MS)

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
