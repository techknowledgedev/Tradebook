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
    activateLicense: (key: string) => Promise<{ valid: boolean; payload?: LicensePayload; error?: string }>
    getLicenseStatus: () => Promise<LicensePayload | null>
    clearLicense: () => Promise<void>
  }
}
