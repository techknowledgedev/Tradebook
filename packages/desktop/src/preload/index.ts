import { contextBridge, ipcRenderer } from 'electron'
import type { LicensePayload }         from '../main/license'

/** Type-safe API exposed to the renderer via contextBridge */
const api = {
  /**
   * Invoke a tRPC procedure via IPC.
   * @param path   Dot-separated router path, e.g. "auth.login"
   * @param type   "query" or "mutation"
   * @param input  Procedure input (serialized as JSON over IPC)
   * @param token  Session token for authenticated procedures
   */
  trpc: (
    path:   string,
    type:   'query' | 'mutation',
    input:  unknown,
    token?: string,
  ): Promise<unknown> =>
    ipcRenderer.invoke('trpc', { path, type, input, token }),

  /** System info */
  platform: process.platform as NodeJS.Platform,

  /** Open a native file picker dialog and return the selected path (or null) */
  selectFile: (filters?: { name: string; extensions: string[] }[]): Promise<string | null> =>
    ipcRenderer.invoke('select-file', filters),

  /** List all printers installed on this machine */
  getPrinters: (): Promise<{ name: string; isDefault: boolean; status: number }[]> =>
    ipcRenderer.invoke('get-printers'),

  /** Print the current page to a named printer (no OS dialog) */
  printInvoice: (printerName?: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('print-invoice', printerName),

  /** Print the current page in thermal-mode to a named printer (no OS dialog) */
  printThermal: (printerName?: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('print-thermal', printerName),

  /** Print a self-contained HTML document of pre-rendered PDF page images (no OS dialog) */
  printPdfPages: (html: string, printerName?: string): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('print-pages', html, printerName),

  /** Listen for menu navigation events sent from main */
  onMenuNavigate: (cb: (path: string) => void) => {
    const listener = (_: Electron.IpcRendererEvent, path: string): void => cb(path)
    ipcRenderer.on('menu-navigate', listener)
    return () => ipcRenderer.removeListener('menu-navigate', listener)
  },

  /** Validate and activate a license key. Returns the payload on success. */
  activateLicense: (key: string): Promise<{ valid: boolean; payload?: LicensePayload; error?: string; gracePeriod?: boolean; graceDaysLeft?: number }> =>
    ipcRenderer.invoke('license:activate', key),

  /** Return the current license payload from disk, or null if no valid key stored. */
  getLicenseStatus: (): Promise<LicensePayload | null> =>
    ipcRenderer.invoke('license:status'),

  /** Remove the stored license key. */
  clearLicense: (): Promise<void> =>
    ipcRenderer.invoke('license:clear'),

  /** Fires when the server revokes the active license. */
  onLicenseRevoked: (cb: () => void): (() => void) => {
    const listener = () => cb()
    ipcRenderer.on('license:revoked', listener)
    return () => ipcRenderer.removeListener('license:revoked', listener)
  },

  /** Fires when the 30-day offline grace period expires without server verification. */
  onLicenseGraceExpired: (cb: () => void): (() => void) => {
    const listener = () => cb()
    ipcRenderer.on('license:grace_expired', listener)
    return () => ipcRenderer.removeListener('license:grace_expired', listener)
  },

  /** Fires when the server successfully verifies a previously offline-activated license. */
  onLicenseVerified: (cb: () => void): (() => void) => {
    const listener = () => cb()
    ipcRenderer.on('license:verified', listener)
    return () => ipcRenderer.removeListener('license:verified', listener)
  },

  /**
   * Open WhatsApp with a pre-filled message via the wa.me URL scheme.
   * Opens the user's default browser — no API key required.
   */
  shareWhatsApp: (phone: string, message: string): Promise<void> =>
    ipcRenderer.invoke('share:whatsapp', phone, message),

  /** Send a PDF document through WhatsApp Business Cloud API. */
  sendWhatsAppDocument: (payload: {
    phoneNumberId: string; accessToken: string; to: string; filename: string; caption: string; pdfBase64: string
  }): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('whatsapp:send-document', payload),

  /**
   * Send an SMS via Fast2SMS REST API (called from main process to avoid CORS).
   */
  sendSms: (payload: {
    apiKey: string; senderId: string; phone: string; message: string
  }): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('sms:send', payload),

  // ── Google Drive Cloud Backup ──────────────────────────────────────────────
  /** Returns true if a Google Drive refresh token is stored. */
  gdriveIsConnected: (): Promise<boolean> =>
    ipcRenderer.invoke('backup:gdrive:isConnected'),

  /** Opens Google OAuth flow (PKCE). clientId from settings. Resolves when done. */
  gdriveAuth: (clientId: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('backup:gdrive:auth', clientId),

  /** Clears the stored refresh token, disconnecting Drive. */
  gdriveDisconnect: (): Promise<void> =>
    ipcRenderer.invoke('backup:gdrive:disconnect'),

  /** Uploads the current DB to Google Drive. Returns Drive file metadata. */
  gdriveUpload: (clientId: string): Promise<{ id: string; name: string; createdTime: string }> =>
    ipcRenderer.invoke('backup:gdrive:upload', clientId),

  /** Lists recent tradebook backup files on Google Drive. */
  gdriveList: (clientId: string): Promise<Array<{ id: string; name: string; createdTime: string; size?: string }>> =>
    ipcRenderer.invoke('backup:gdrive:list', clientId),

  /** Downloads a Drive file and restarts the app to apply the restored DB. */
  gdriveRestore: (clientId: string, fileId: string): Promise<void> =>
    ipcRenderer.invoke('backup:gdrive:restore', clientId, fileId),

  // ── Cloud Sync (Beta) — LibSQL embedded replica ────────────────────────────
  /** Current sync config (auth token is never returned, only hasToken). */
  syncGetConfig: (): Promise<{ url: string; hasToken: boolean; intervalSec: number } | null> =>
    ipcRenderer.invoke('sync:get-config'),

  /** Save (or clear with null) the sync config. Takes effect after app restart. */
  syncSetConfig: (config: { url: string; authToken?: string; intervalSec?: number } | null): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('sync:set-config', config),

  /** Live sync status: enabled, url, lastSyncAt, lastError. */
  syncStatus: (): Promise<{ enabled: boolean; url: string; lastSyncAt: string | null; lastError: string | null }> =>
    ipcRenderer.invoke('sync:status'),

  /** Trigger an immediate sync with the remote primary. */
  syncNow: (): Promise<{ enabled: boolean; url: string; lastSyncAt: string | null; lastError: string | null }> =>
    ipcRenderer.invoke('sync:now'),
}

contextBridge.exposeInMainWorld('api', api)

// Make TypeScript aware of window.api in the renderer package (via env.d.ts)
export type ElectronAPI = typeof api
