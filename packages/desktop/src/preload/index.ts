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

  /** Listen for menu navigation events sent from main */
  onMenuNavigate: (cb: (path: string) => void) => {
    const listener = (_: Electron.IpcRendererEvent, path: string): void => cb(path)
    ipcRenderer.on('menu-navigate', listener)
    return () => ipcRenderer.removeListener('menu-navigate', listener)
  },

  /** Validate and activate a license key. Returns the payload on success. */
  activateLicense: (key: string): Promise<{ valid: boolean; payload?: LicensePayload; error?: string }> =>
    ipcRenderer.invoke('license:activate', key),

  /** Return the current license payload from disk, or null if no valid key stored. */
  getLicenseStatus: (): Promise<LicensePayload | null> =>
    ipcRenderer.invoke('license:status'),

  /** Remove the stored license key. */
  clearLicense: (): Promise<void> =>
    ipcRenderer.invoke('license:clear'),
}

contextBridge.exposeInMainWorld('api', api)

// Make TypeScript aware of window.api in the renderer package (via env.d.ts)
export type ElectronAPI = typeof api
