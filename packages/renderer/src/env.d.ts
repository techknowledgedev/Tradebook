/// <reference types="vite/client" />
/**
 * Type declarations for globals injected by the desktop preload or Vite define.
 */

interface LicensePayload {
  customerId: string
  email:      string
  features:   string[]
  seats:      number
  expiresAt:  string | null
  machineId:  string | null
  issuedAt:   string
  iss:        string
  /** True when the license was activated offline and not yet server-verified. */
  gracePeriod?:   boolean
  /** Days remaining in the offline grace period (0 = expired). */
  graceDaysLeft?: number | null
}

interface Window {
  /**
   * True in Electron renderer (injected by electron.vite.config.ts define),
   * false / undefined in the web browser.
   */
  __ELECTRON__?: boolean

  /** Exposed by packages/desktop/src/preload/index.ts via contextBridge */
  api?: {
    trpc: (
      path:   string,
      type:   'query' | 'mutation',
      input:  unknown,
      token?: string,
    ) => Promise<unknown>
    platform: NodeJS.Platform
    onMenuNavigate: (cb: (path: string) => void) => () => void
    selectFile: (filters?: { name: string; extensions: string[] }[]) => Promise<string | null>
    getPrinters: () => Promise<{ name: string; isDefault: boolean; status: number }[]>
    printInvoice: (printerName?: string) => Promise<{ success: boolean; error?: string }>
    printThermal: (printerName?: string) => Promise<{ success: boolean; error?: string }>
    printPdfPages: (html: string, printerName?: string) => Promise<{ success: boolean; error?: string }>
    activateLicense: (key: string) => Promise<{ valid: boolean; payload?: LicensePayload; error?: string; gracePeriod?: boolean; graceDaysLeft?: number }>
    getLicenseStatus: () => Promise<LicensePayload | null>
    clearLicense: () => Promise<void>
    onLicenseRevoked:      (cb: () => void) => () => void
    onLicenseGraceExpired: (cb: () => void) => () => void
    onLicenseVerified:     (cb: () => void) => () => void
    shareWhatsApp: (phone: string, message: string) => Promise<void>
    sendWhatsAppDocument: (payload: {
      phoneNumberId: string
      accessToken:   string
      to:            string
      filename:      string
      caption:       string
      pdfBase64:     string
    }) => Promise<{ ok: boolean; error?: string }>
    sendSms: (payload: { apiKey: string; senderId: string; phone: string; message: string }) => Promise<{ ok: boolean; error?: string }>
    // Google Drive Cloud Backup
    gdriveIsConnected: () => Promise<boolean>
    gdriveAuth:        (clientId: string) => Promise<{ ok: boolean }>
    gdriveDisconnect:  () => Promise<void>
    gdriveUpload:      (clientId: string) => Promise<{ id: string; name: string; createdTime: string }>
    gdriveList:        (clientId: string) => Promise<Array<{ id: string; name: string; createdTime: string; size?: string }>>
    gdriveRestore:     (clientId: string, fileId: string) => Promise<void>
    syncGetConfig:     () => Promise<{ url: string; hasToken: boolean; intervalSec: number } | null>
    syncSetConfig:     (config: { url: string; authToken?: string; intervalSec?: number } | null) => Promise<{ ok: boolean; error?: string }>
    syncStatus:        () => Promise<{ enabled: boolean; url: string; lastSyncAt: string | null; lastError: string | null }>
    syncNow:           () => Promise<{ enabled: boolean; url: string; lastSyncAt: string | null; lastError: string | null }>
  }
}
